using System.Text.Json;

namespace LexPen.Tests;

// web/csv.js run under Jint: the page's CSV reader, detection, value formats and CSVW (docs/plans/executed/PLAN-csv-columns.md).
public class CsvTests
{
    static readonly string Source = File.ReadAllText(Path.Combine(AppHost.FindProjectFolder(AppContext.BaseDirectory, "web")!, "csv.js"));

    // An expression's value as JSON.
    static JsonElement Js(string setup, string expr)
    {
        var engine = new Jint.Engine();
        engine.Execute(Source);
        engine.Execute(setup);
        return JsonDocument.Parse(engine.Evaluate($"JSON.stringify({expr})").ToString()).RootElement;
    }

    static JsonElement Js(string expr) => Js("", expr);

    // JSON with its keys in order, to compare objects whose keys came in another order.
    static string Canonical(JsonElement e) => e.ValueKind switch
    {
        JsonValueKind.Object => "{" + string.Join(",", e.EnumerateObject().OrderBy(p => p.Name, StringComparer.Ordinal).Select(p => JsonSerializer.Serialize(p.Name) + ":" + Canonical(p.Value))) + "}",
        JsonValueKind.Array => "[" + string.Join(",", e.EnumerateArray().Select(Canonical)) + "]",
        _ => e.GetRawText(),
    };

    // A Markdown table from strings: padded to the widest text (3 at least), a right-aligned column padded on the left
    // and its delimiter ending in ':', a pipe escaped, a line break a space, a missing value empty.
    [Fact]
    public void AMarkdownTableIsLinedUpWithItsAlignmentAndEscapes()
    {
        var table = Js("csvMarkdownTable(['Id', 'Name'], [['1', 'a|b'], ['12', 'two\\nlines'], ['3']], [true, false])").GetString();
        Assert.Equal(
            "|  Id | Name      |\n" +
            "| --: | --------- |\n" +
            "|   1 | a\\|b      |\n" +
            "|  12 | two lines |\n" +
            "|   3 |           |\n", table);
    }

    // ---------- The definition set by steps (csvStep, csvSteps: macros and recording) ----------
    const string Plain = "var t = 'id,name,state\\n1,a,on\\n2,b,off\\n'; var d = csvDefinition({ skip: 0, header: 0 });";

    static JsonElement Step(string action, string values, string setup = Plain) => Js(setup, $"csvStep(d, '{action}', {values}, t)");

    [Fact]
    public void TheHeaderMovesTheFirstDataLineBelowIt()
    {
        var def = Step("header", "[1]").GetProperty("def");
        Assert.Equal(1, def.GetProperty("header").GetInt32());
        Assert.Equal(1, def.GetProperty("skip").GetInt32());   // the data from line 2
        Assert.Equal("name", Js(Plain, "csvColumnNames(csvStep(d, 'header', [1], t).def, t)[1]").GetString());
    }

    [Fact]
    public void TheFirstDataLineIsOneBasedAndNotOnTheHeader()
    {
        Assert.Equal(2, Step("firstDataLine", "[3]").GetProperty("def").GetProperty("skip").GetInt32());
        var setup = Plain + " d = csvStep(d, 'header', [2], t).def;";
        Assert.Contains("the header is on line 2", Step("firstDataLine", "[2]", setup).GetProperty("error").GetString());
        Assert.True(Step("firstDataLine", "[0]").TryGetProperty("error", out _));
    }

    [Fact]
    public void TheDelimiterQuoteAndEscape()
    {
        var def = Step("delimiter", "[';', 'trim']").GetProperty("def");
        Assert.Equal(";", def.GetProperty("delimiter").GetString());
        Assert.True(def.GetProperty("trim").GetBoolean());
        Assert.True(Step("delimiter", "[';', 'maybe']").TryGetProperty("error", out _));
        def = Step("quote", "['[', ']']").GetProperty("def");
        Assert.Equal("[", def.GetProperty("quote").GetString());
        Assert.Equal("]", def.GetProperty("quoteEnd").GetString());
        def = Step("quote", "[\"'\"]").GetProperty("def");
        Assert.Equal("'", def.GetProperty("quoteEnd").GetString());
        def = Step("escape", "['char', '\\\\']").GetProperty("def");
        Assert.Equal("char", def.GetProperty("escape").GetString());
        Assert.Equal("\\", def.GetProperty("escapeChar").GetString());
        Assert.True(Step("escape", "['char']").TryGetProperty("error", out _));
        Assert.True(Step("escape", "['twice']").TryGetProperty("error", out _));
    }

    [Fact]
    public void AColumnByPlaceOrNameWithSeveralAttributes()
    {
        var setup = Plain + " d = csvStep(d, 'header', [1], t).def;";
        var col = Step("column", "[2, 'name', 'Who', 'type', 'TEXT', 'hidden', 'true', 'width', 12]", setup).GetProperty("def").GetProperty("columns")[1];
        Assert.Equal("Who", col.GetProperty("name").GetString());
        Assert.Equal("text", col.GetProperty("type").GetString());
        Assert.True(col.GetProperty("hidden").GetBoolean());
        Assert.Equal(12, col.GetProperty("width").GetInt32());
        col = Step("column", "['state', 'quoteStart', '[', 'quoteEnd', ']']", setup).GetProperty("def").GetProperty("columns")[2];
        Assert.Equal("[", col.GetProperty("quote").GetString());
        Assert.Equal("]", col.GetProperty("quoteEnd").GetString());
        col = Step("column", "[1, 'quote', \"'\"]", setup).GetProperty("def").GetProperty("columns")[0];
        Assert.Equal("'", col.GetProperty("quote").GetString());
        Assert.Equal("'", col.GetProperty("quoteEnd").GetString());
        col = Step("column", "[2, 'type', 'date', 'local', 'true']", setup).GetProperty("def").GetProperty("columns")[1];
        Assert.True(col.GetProperty("local").GetBoolean());
    }

    [Theory]
    [InlineData("[4, 'name', 'x']", "there is no column 4")]
    [InlineData("['nope', 'name', 'x']", "there is no column named")]
    [InlineData("[1, 'colour', 'red']", "is not a column attribute")]
    [InlineData("[1, 'type', 'money']", "is not a type")]
    [InlineData("[1, 'width', 'wide']", "the width is a number")]
    [InlineData("[1, 'name']", "attribute and value pairs")]
    public void AColumnStepThatDoesNotFit(string values, string error) =>
        Assert.Contains(error, Step("column", values, Plain + " d = csvStep(d, 'header', [1], t).def;").GetProperty("error").GetString());

    [Fact]
    public void TheColumnOrderByPlaceByNameAndMixed()
    {
        var setup = Plain + " d = csvStep(d, 'header', [1], t).def;";
        foreach (var values in new[] { "[3, 1, 2]", "['state', 'id', 'name']", "['state', 1, 'name']" })
        {
            var slots = Js(setup, $"csvSlots(csvStep(d, 'columnOrder', {values}, t).def, 3)");
            Assert.Equal([2, 0, 1], slots.EnumerateArray().Select(e => e.GetInt32()));
        }
        Assert.Contains("missing: 3 (state)", Step("columnOrder", "[1, 2]", setup).GetProperty("error").GetString());
        Assert.Contains("twice", Step("columnOrder", "[1, 1, 2]", setup).GetProperty("error").GetString());
    }

    // What a recording writes: only what changed, the file first, one step per column, the order last; columns fitted
    // again (by the header set) give no step.
    [Fact]
    public void TheStepsFromOneDefinitionToAnother()
    {
        var setup = Plain + """
             var a = csvStep(d, 'header', [1], t).def;
             var b = JSON.parse(JSON.stringify(a)); b.delimiter = ',';
             b.columns[1].name = 'Who'; b.columns[1].width = 9; b.columns[2].hidden = true;
             b.columns[0].order = 2; b.columns[1].order = 0; b.columns[2].order = 1;
             """;
        var steps = Js(setup, "csvSteps(d, b, t)").EnumerateArray().Select(s => s.GetProperty("action").GetString() + " " + s.GetProperty("values").GetRawText()).ToArray();
        Assert.Equal([
            "header [1]",
            "column [\"name\",\"name\",\"Who\",\"width\",9]",
            "column [\"state\",\"hidden\",\"true\"]",
            "columnOrder [\"Who\",\"state\",\"id\"]",
        ], steps);
        // Played back, the steps give the same definition.
        Assert.Equal("[1,2,0]", Js(setup, "csvSlots(csvSteps(d, b, t).reduce((x, s) => csvStep(x, s.action, s.values, t).def, d), 3)").GetRawText());
        Assert.Equal("[]", Js(setup, "csvSteps(a, a, t)").GetRawText());
    }

    [Fact]
    public void AColumnWhoseNameRepeatsIsByPlace()
    {
        var setup = "var t = 'x,x\\n1,2\\n'; var d = csvStep(csvDefinition({ skip: 0, header: 0 }), 'header', [1], t).def;" +
            " var b = JSON.parse(JSON.stringify(d)); b.columns[1].width = 5;";
        Assert.Equal("[2,\"width\",5]", Js(setup, "csvSteps(d, b, t)[0].values").GetRawText());
    }

    static string[][] Rows(JsonElement read) =>
        read.GetProperty("rows").EnumerateArray().Select(r => r.GetProperty("fields").EnumerateArray().Select(f => f.GetProperty("text").GetString()!).ToArray()).ToArray();

    [Fact]
    public void AHeaderAndRowsWithQuotesDelimitersAndLineBreaksInside()
    {
        var read = Js("var t = 'a,b,c\\r\\n1,\"x, y\",\"say \"\"hi\"\"\"\\r\\n2,\"two\\nlines\",z\\r\\n';", "csvRead(t, csvDefinition())");
        Assert.Equal(["a", "b", "c"], read.GetProperty("names").EnumerateArray().Select(n => n.GetString()));
        var rows = Rows(read);
        Assert.Equal(["1", "x, y", "say \"hi\""], rows[0]);
        Assert.Equal(["2", "two\nlines", "z"], rows[1]);
        Assert.Equal(2, rows.Length);
    }

    [Fact]
    public void AFieldKnowsWhereItIsInTheText()
    {
        var read = Js("var t = 'a;b\\n12;\"cd\"\\n';", "csvRead(t, csvDefinition({ delimiter: ';' }))");
        var f = read.GetProperty("rows")[0].GetProperty("fields")[1];
        Assert.Equal(7, f.GetProperty("start").GetInt32());
        Assert.Equal(11, f.GetProperty("end").GetInt32());
        Assert.True(f.GetProperty("quoted").GetBoolean());
    }

    [Fact]
    public void AnEscapeCharacterInsteadOfADoubledQuote()
    {
        var read = Js("var t = '1,\"a\\\\\"b\"\\n';", "csvRead(t, csvDefinition({ skip: 0, header: 0, escape: 'char' }))");
        Assert.Equal(["1", "a\"b"], Rows(read)[0]);
    }

    [Fact]
    public void QuotesOfTwoSignsAndPerColumn()
    {
        var read = Js("var t = '[a],<b>\\n';",
            "csvRead(t, csvDefinition({ skip: 0, header: 0, quote: '[', quoteEnd: ']', columns: [{}, { quote: '<', quoteEnd: '>' }] }))");
        Assert.Equal(["a", "b"], Rows(read)[0]);
    }

    [Fact]
    public void AQuoteThatNeverEndsStopsAtItsLine()
    {
        var read = Js("var t = '1,\"open\\n2,b\\n';", "csvRead(t, csvDefinition({ skip: 0, header: 0 }))");
        var rows = read.GetProperty("rows");
        Assert.True(rows[0].GetProperty("problem").GetBoolean());
        Assert.Equal(["2", "b"], Rows(read)[1]);
    }

    [Fact]
    public void LinesBeforeTheData()
    {
        var read = Js("var t = 'Export of 2026\\nname,age\\nAnn,30\\n';", "csvRead(t, csvDefinition({ skip: 2, header: 2 }))");
        Assert.Equal("Export of 2026", read.GetProperty("pre")[0].GetProperty("text").GetString());
        Assert.Equal(["name", "age"], read.GetProperty("names").EnumerateArray().Select(n => n.GetString()));
        Assert.Equal(["Ann", "30"], Rows(read)[0]);
    }

    [Fact]
    public void DetectsTheDelimiterHeaderAndTypes()
    {
        var def = Js("var t = 'id;amount;when;ok;name\\n1;1.234,50;31-12-2025;yes;Ann\\n2;7,25;01-01-2026;no;Bob\\n';", "csvDetect(t)");
        Assert.Equal(";", def.GetProperty("delimiter").GetString());
        Assert.Equal(1, def.GetProperty("header").GetInt32());
        var cols = def.GetProperty("columns");
        Assert.Equal("integer", cols[0].GetProperty("type").GetString());
        Assert.Equal("decimal", cols[1].GetProperty("type").GetString());
        Assert.Equal(",", cols[1].GetProperty("decimal").GetString());
        Assert.Equal(".", cols[1].GetProperty("group").GetString());
        Assert.Equal("date", cols[2].GetProperty("type").GetString());
        Assert.Equal("dd-MM-yyyy", cols[2].GetProperty("pattern").GetString());
        Assert.Equal("boolean", cols[3].GetProperty("type").GetString());
        Assert.Equal("text", cols[4].GetProperty("type").GetString());
        Assert.Equal("name", cols[4].GetProperty("name").GetString());
    }

    [Fact]
    public void DetectsLinesBeforeTheHeader()
    {
        var def = Js("var t = 'Export of 2026-11-05\\r\\n\\r\\nid;name\\r\\n1;Ann\\r\\n2;Bob\\r\\n';", "csvDetect(t)");
        Assert.Equal(3, def.GetProperty("skip").GetInt32());
        Assert.Equal(3, def.GetProperty("header").GetInt32());
        Assert.Equal(2, def.GetProperty("columns").GetArrayLength());
        Assert.Equal("id", def.GetProperty("columns")[0].GetProperty("name").GetString());
    }

    [Fact]
    public void AKeptDefinitionFollowsColumnsByNameAndDetectsNewOnes()
    {
        var setup = """
            var kept = csvDefinition({ columns: [{ name: 'id', type: 'integer', align: 'right' }, { name: 'amount', type: 'decimal', decimal: ',', format: '0.00' }] });
            var t = 'amount,id,note\n1,5,x\n2,6,y\n';
            """;
        var cols = Js(setup, "csvFit(kept, t).columns");
        Assert.Equal("amount", cols[0].GetProperty("name").GetString());
        Assert.Equal("0.00", cols[0].GetProperty("format").GetString());
        Assert.Equal("integer", cols[1].GetProperty("type").GetString());
        Assert.Equal("note", cols[2].GetProperty("name").GetString());
        Assert.Equal("text", cols[2].GetProperty("type").GetString());
    }

    [Fact]
    public void NoHeaderWhenTheFirstRowHasNumbers()
    {
        var def = Js("var t = '1,2\\n3,4\\n';", "csvDetect(t)");
        Assert.Equal(0, def.GetProperty("header").GetInt32());
        Assert.Equal("Column 1", def.GetProperty("columns")[0].GetProperty("name").GetString());
    }

    [Theory]
    [InlineData("1.234,5", "{ type: 'decimal', decimal: ',', group: '.', format: '#,##0.00' }", "1.234,50", true)]
    [InlineData("1234.5", "{ type: 'decimal', decimal: '.', format: '0.0' }", "1234.5", true)]
    [InlineData("-1234", "{ type: 'integer', format: '#,##0' }", "-1,234", true)]
    [InlineData("12a", "{ type: 'integer' }", "12a", false)]
    [InlineData("31-12-2025", "{ type: 'date', pattern: 'dd-MM-yyyy' }", "2025-12-31", true)]
    [InlineData("2025-12-31T08:05", "{ type: 'date', pattern: \"yyyy-MM-dd'T'HH:mm\", format: 'dd/MM/yyyy HH:mm' }", "31/12/2025 08:05", true)]
    [InlineData("32-12-2025", "{ type: 'date', pattern: 'dd-MM-yyyy' }", "32-12-2025", false)]
    [InlineData("2024-05-01T12:34:56.789Z", "{ type: 'date', pattern: \"yyyy-MM-dd'T'HH:mm:ss.fffK\", format: 'yyyy-MM-dd HH:mm' }", "2024-05-01 12:34", true)]
    [InlineData("2024-05-01T12:34:56.7+02:00", "{ type: 'date', pattern: \"yyyy-MM-dd'T'HH:mm:ss.fffK\", format: 'HH:mm:ss.fff' }", "12:34:56.700", true)]
    [InlineData("2024-05-01T12:34:56", "{ type: 'date', pattern: \"yyyy-MM-dd'T'HH:mm:ss.fffK\" }", "2024-05-01T12:34:56", false)]
    [InlineData("anything", "{ type: 'text' }", "anything", true)]
    public void AValueInItsColumnsFormat(string raw, string col, string shown, bool ok)
    {
        var r = Js($"csvShow({JsonSerializer.Serialize(raw)}, {col})");
        Assert.Equal(shown, r.GetProperty("text").GetString());
        Assert.Equal(ok, r.GetProperty("ok").GetBoolean());
    }

    [Fact]
    public void ADateWithAZoneIsShownInWindowsTimeZoneWhenLocal()
    {
        static string Local(string iso) => DateTimeOffset.Parse(iso).ToLocalTime().ToString("yyyy-MM-dd HH:mm");
        const string col = "{ type: 'date', pattern: \"yyyy-MM-dd'T'HH:mm:ss.fffK\", format: 'yyyy-MM-dd HH:mm', local: true }";
        Assert.Equal(Local("2024-05-01T12:34:56Z"), Js($"csvShow('2024-05-01T12:34:56.789Z', {col})").GetProperty("text").GetString());
        Assert.Equal(Local("2024-12-31T23:30:00-05:00"), Js($"csvShow('2024-12-31T23:30:00.0-0500', {col})").GetProperty("text").GetString());
    }

    [Fact]
    public void DetectsAnIsoDateWithAFractionAndAZone()
    {
        var def = Js("var t = 'id,when\\n1,2024-05-01T12:34:56.789Z\\n2,2024-05-02T08:00:00.1Z\\n';", "csvDetect(t)");
        var col = def.GetProperty("columns")[1];
        Assert.Equal("date", col.GetProperty("type").GetString());
        Assert.Equal("yyyy-MM-dd'T'HH:mm:ss.fffK", col.GetProperty("pattern").GetString());
    }

    // Guess (the column box, the Columns window): the pattern that reads every value, or null.
    [Theory]
    [InlineData("['2026-11-24T07:11:16.4685252+00:00', '2026-11-25T08:00:00.1+00:00']", "yyyy-MM-dd'T'HH:mm:ss.fffK")]
    [InlineData("['24-11-2026', '01-12-2026']", "dd-MM-yyyy")]
    [InlineData("['1-2-2026', '24-11-2026']", "d-M-yyyy")]
    [InlineData("['11/24/2026', '12/01/2026']", "MM/dd/yyyy")]   // a second part above 12: month first
    [InlineData("['03/04/2026']", "dd/MM/yyyy")]                 // either way: day first
    [InlineData("['24.11.2026 07:11', '25.11.2026 8:05']", "dd.MM.yyyy H:mm")]
    [InlineData("['24-11-26 07:11:16']", "dd-MM-yy HH:mm:ss")]
    [InlineData("['2026/11/24', '2026/11/25']", "yyyy/MM/dd")]
    [InlineData("['20261124']", "yyyyMMdd")]
    [InlineData("['07:11', '23:59']", "HH:mm")]
    [InlineData("['24-11-2026 07:11', '25-11-2026']", null)]     // a time in one, not in the other
    [InlineData("['32-13-2026']", null)]
    [InlineData("['hello']", null)]
    [InlineData("[' ', '']", null)]
    public void AGuessedDatePattern(string values, string? pattern) =>
        Assert.Equal(pattern, Js($"csvGuessDate({values})").ValueKind == JsonValueKind.Null ? null : Js($"csvGuessDate({values})").GetString());

    [Fact]
    public void DateChoicesHaveTheGuessFirstThenWhatReadsMost()
    {
        var list = Js("csvDateChoices(['2026-11-24T07:11:16.4685252+00:00', ''], 'yyyy-MM-dd')");
        Assert.Equal("yyyy-MM-dd'T'HH:mm:ss.fffK", list[0].GetProperty("pattern").GetString());
        Assert.True(list[0].GetProperty("guess").GetBoolean());
        Assert.Equal(1, list[0].GetProperty("reads").GetInt32());
        Assert.Equal(1, list[0].GetProperty("of").GetInt32());
        Assert.Equal(0, list[1].GetProperty("reads").GetInt32());   // nothing else reads it: the list's order
        Assert.Equal(1, list.EnumerateArray().Count(p => p.GetProperty("pattern").GetString() == "yyyy-MM-dd"));   // once
    }

    [Fact]
    public void ADateCheckShowsTheFirstValueReadOrTheFirstThatDoesNot()
    {
        Assert.Equal("24-11-2026 07:11 -> 2026-11-24 07:11:00", Js("csvDateCheck(['24-11-2026 07:11'], 'dd-MM-yyyy HH:mm')").GetProperty("text").GetString());
        var bad = Js("csvDateCheck(['24-11-2026', '2026-11-25'], 'dd-MM-yyyy')");
        Assert.False(bad.GetProperty("ok").GetBoolean());
        Assert.Equal("does not read: 2026-11-25", bad.GetProperty("text").GetString());
    }

    // Replace: every value of the column through a regular expression before it is read; the header as it is.
    [Fact]
    public void AColumnsReplaceChangesItsValuesBeforeTheyAreRead()
    {
        const string setup = "var t = 'id,closed\\n1,null\\n2,24-11-2026\\n3, null \\n'; " +
            "var d = csvDefinition({ columns: [{ name: 'id' }, { name: 'closed', type: 'date', pattern: 'dd-MM-yyyy', trim: true, replace: '^null$' }] });";
        Assert.Equal("[\"\",\"24-11-2026\",\"\"]", Js(setup, "csvRead(t, d).rows.map(r => r.fields[1].text)").GetRawText());
        Assert.Equal("dd-MM-yyyy", Js(setup, "csvGuessDate(csvRead(t, d).rows.map(r => r.fields[1].text))").GetString());
        Assert.Equal("[\"id\",\"closed\"]", Js(setup.Replace("^null$", "^\\\\w+$"), "csvRead(t, d).names").GetRawText());   // the header as it is
        Assert.Equal("[\"x24\",\"x11\"]", Js("var d = csvDefinition({ columns: [{ replace: '(\\\\d+)-.*', replaceWith: 'x$1' }] });",
            "csvRead('h\\n24-11\\n11-2\\n', d).rows.map(r => r.fields[0].text)").GetRawText());
        // Not a regular expression: not used.
        Assert.Equal("[\"a(\"]", Js("var d = csvDefinition({ columns: [{ replace: '(' }] });", "csvRead('h\\na(\\n', d).rows.map(r => r.fields[0].text)").GetRawText());
    }

    [Fact]
    public void ReplaceIsAStepRecordedAndKeptInCsvw()
    {
        const string setup = "var t = 'id,closed\\n1,null\\n'; var d = csvDefinition({ columns: [{ name: 'id' }, { name: 'closed' }] });";
        var after = Js(setup, "csvStep(d, 'column', ['closed', 'replace', 'null', 'replaceWith', '-'], t).def.columns[1]");
        Assert.Equal("null", after.GetProperty("replace").GetString());
        Assert.Equal("-", after.GetProperty("replaceWith").GetString());
        Assert.StartsWith("replace: not a regular expression", Js(setup, "csvStep(d, 'column', ['closed', 'replace', '('], t).error").GetString());
        Assert.False(Js(setup, "csvStep(csvStep(d, 'column', ['closed', 'replace', 'null'], t).def, 'column', ['closed', 'replace', ''], t).def.columns[1]").TryGetProperty("replace", out _));
        Assert.Equal("[{\"action\":\"column\",\"values\":[\"closed\",\"replace\",\"null\"]}]",
            Js(setup, "csvSteps(d, csvStep(d, 'column', ['closed', 'replace', 'null'], t).def, t)").GetRawText());
        var back = Js(setup, "csvwRead(csvwWrite(csvStep(d, 'column', ['closed', 'replace', '^null$', 'replaceWith', 'x'], t).def, 'a.csv')).columns[1]");
        Assert.Equal("^null$", back.GetProperty("replace").GetString());
        Assert.Equal("x", back.GetProperty("replaceWith").GetString());
    }

    // No number in the data: no header detected, the columns Column 1, 2, ...; csv.header 1 then gives them the
    // header's names (a name of your own stays), so csv.column "createdAt" finds it.
    [Fact]
    public void AHeaderSetLaterNamesTheColumnsDetectedWithout()
    {
        const string setup = "var t = 'connectionId,createdAt,bank\\nab-1,2024-05-01T12:34:56Z,RABO\\ncd-2,null,ING\\n'; var d = csvDetect(t);";
        Assert.Equal(0, Js(setup, "d.header").GetInt32());
        Assert.Equal("[\"connectionId\",\"createdAt\",\"bank\"]",
            Js(setup, "csvStep(csvStep(d, 'firstDataLine', [2], t).def, 'header', [1], t).def.columns.map(c => c.name)").GetRawText());
        Assert.Equal("[\"Mine\",\"createdAt\",\"bank\"]",
            Js(setup + " d.columns[0].name = 'Mine';", "csvStep(csvStep(d, 'firstDataLine', [2], t).def, 'header', [1], t).def.columns.map(c => c.name)").GetRawText());
        Assert.True(Js(setup, "csvStep(csvStep(csvStep(d, 'firstDataLine', [2], t).def, 'header', [1], t).def, 'column', ['createdAt', 'local', 'true'], t).def.columns[1].local").GetBoolean());
        // Detected again under the header: the dates a date column (with the header among its values it was text).
        Assert.Equal("date", Js(setup.Replace(",null,", ",2024-05-02T08:00:00Z,"),
            "csvStep(csvStep(d, 'firstDataLine', [2], t).def, 'header', [1], t).def.columns[1].type").GetString());
    }

    [Fact]
    public void ADayMonthYearColumnWithOneDigitPartsIsDetectedAsDate()
    {
        var col = Js("var t = 'id,when\\n1,1-2-2026\\n2,24-11-2026\\n';", "csvDetect(t)").GetProperty("columns")[1];
        Assert.Equal("d-M-yyyy", col.GetProperty("pattern").GetString());
    }

    [Fact]
    public void ADefinitionRoundTripsThroughCsvw()
    {
        var setup = """
            var def = csvDefinition({ delimiter: ';', quote: '[', quoteEnd: ']', skip: 3, header: 2, trim: true, columns: [
              { name: 'Id', type: 'integer', decimal: '.', group: '', align: 'right' },
              { name: 'Amount', type: 'decimal', decimal: ',', group: '.', format: '#,##0.00', align: 'right', width: 12 },
              { name: 'When', type: 'date', pattern: 'dd-MM-yyyy', align: 'right', hidden: true },
              { name: 'Note', type: 'auto', align: 'left', order: 0, quote: '<', quoteEnd: '>' } ] });
            var json = csvwWrite(def, 'data.csv');
            """;
        var back = Js(setup, "csvwRead(json)");
        var orig = Js(setup, "def");
        Assert.Equal(Canonical(orig), Canonical(back));
        var meta = Js(setup, "JSON.parse(json)");
        Assert.Equal("http://www.w3.org/ns/csvw", meta.GetProperty("@context").GetString());
        Assert.Equal(1, meta.GetProperty("dialect").GetProperty("skipRows").GetInt32());
        Assert.Equal("decimal", meta.GetProperty("tableSchema").GetProperty("columns")[1].GetProperty("datatype").GetProperty("base").GetString());
    }

    [Fact]
    public void ReadsAnotherToolsCsvw()
    {
        var json = """
            { "@context": "http://www.w3.org/ns/csvw", "url": "x.csv",
              "dialect": { "delimiter": "\t", "header": true },
              "tableSchema": { "columns": [
                { "name": "price", "titles": ["Price"], "datatype": { "base": "number", "format": { "decimalChar": "," } } },
                { "name": "day", "datatype": { "base": "date", "format": "d.M.yyyy" } },
                { "name": "x", "virtual": true } ] } }
            """;
        var def = Js($"csvwRead({JsonSerializer.Serialize(json)})");
        Assert.Equal("\t", def.GetProperty("delimiter").GetString());
        Assert.Equal(1, def.GetProperty("header").GetInt32());
        var cols = def.GetProperty("columns");
        Assert.Equal(2, cols.GetArrayLength());
        Assert.Equal("Price", cols[0].GetProperty("name").GetString());
        Assert.Equal("decimal", cols[0].GetProperty("type").GetString());
        Assert.Equal(",", cols[0].GetProperty("decimal").GetString());
        Assert.Equal("d.M.yyyy", cols[1].GetProperty("pattern").GetString());
    }
}
