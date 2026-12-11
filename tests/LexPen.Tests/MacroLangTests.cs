using System.Text.Json;

namespace LexPen.Tests;

// web/macrolang.js run under Jint: a line ending in \ goes on on the next.
public class MacroLangTests
{
    static readonly string Source = File.ReadAllText(Path.Combine(AppHost.FindProjectFolder(AppContext.BaseDirectory, "web")!, "macrolang.js"));

    // The macro's problems as "line:col message" and its steps as "op@line".
    static (string[] Problems, string[] Steps) Program(string text)
    {
        var engine = new Jint.Engine();
        engine.Execute(Source);
        engine.SetValue("text", text);
        var json = engine.Evaluate("JSON.stringify((p => ({ problems: p.problems, steps: p.main.code }))(macroProgram(text, {})))").ToString();
        var root = JsonDocument.Parse(json).RootElement;
        return (
            root.GetProperty("problems").EnumerateArray().Select(p => $"{p.GetProperty("line")}:{p.GetProperty("col")} {p.GetProperty("message").GetString()}").ToArray(),
            root.GetProperty("steps").EnumerateArray().Select(s => $"{s.GetProperty("op").GetString()}@{s.GetProperty("line")}").ToArray());
    }

    [Fact]
    public void ABackslashAtTheEndJoinsTheNextLineIntoOneStatementAtItsFirstLine()
    {
        var joined = Program("set $a = 1 + \\\n   2 + \\\r\n   3\ntype $a");
        var plain = Program("set $a = 1 + 2 + 3\ntype $a");
        Assert.Empty(joined.Problems);
        Assert.Equal(plain.Steps.Select(s => s.Split('@')[0]), joined.Steps.Select(s => s.Split('@')[0]));
        Assert.Equal("1", joined.Steps[0].Split('@')[1]);
        Assert.Equal("4", joined.Steps[^1].Split('@')[1]);
    }

    [Fact]
    public void AMistakeOnAContinuedLineIsReportedAtThatLineAndColumn()
    {
        var (problems, _) = Program("set $a = 1 + \\\n 2 + \\\n 3 ~");
        Assert.Equal("3:3 \"~\" is not part of the macro language", Assert.Single(problems));
    }

    [Fact]
    public void ABackslashInTextOrACommentDoesNotContinue()
    {
        Assert.Empty(Program("# a note \\\ntype \"b\"").Problems);
        Assert.Contains(Program("type \"a\\\ntype \"b\"").Problems, p => p.StartsWith("1:"));
        Assert.Empty(Program("type \"x\\\\\" \\\n & \"y\"").Problems);
    }

    // A run where every action throws `thrown` (JavaScript): the error it ends with as "line message".
    static string RunError(string text, string thrown)
    {
        var engine = new Jint.Engine();
        engine.Execute(Source);
        engine.SetValue("text", text);
        engine.Execute($$"""
            var out = 'pending';
            const env = { action() { throw {{thrown}}; } };
            runMacro(macroProgram(text, {}), env).then(r => { out = (r.error?.line ?? 'none') + ' ' + r.error?.message; });
            """);
        engine.Advanced.ProcessTasks();
        return engine.Evaluate("out").ToString();
    }

    [Fact]
    public void AStepsErrorThatStopsTheMacroKeepsItsLine()
    {
        Assert.Equal("2 there is no action x", RunError("set $a = 1\nx", "new MacroError('there is no action x')"));
        Assert.Equal("2 broken", RunError("set $a = 1\nx", "new Error('broken')"));
        // Inside a procedure: the line of the step there, not of the call.
        Assert.Equal("3 there is no action x", RunError("p\nprocedure p\n  x\nendprocedure", "new MacroError('there is no action x')"));
    }

    // A run where every action is noted: "name arg arg" per call, a line each.
    static string RunActions(string text)
    {
        var engine = new Jint.Engine();
        engine.Execute(Source);
        engine.SetValue("text", text);
        engine.Execute("""
            var out = [];
            const env = { action(name, args) { out.push([name, ...args].join(' ')); } };
            const program = macroProgram(text, {});
            if (program.problems.length) out.push(program.problems.map(p => p.message).join('; '));
            else runMacro(program, env);
            """);
        engine.Advanced.ProcessTasks();
        return engine.Evaluate("out.join('\\n')").ToString();
    }

    [Fact]
    public void AnActionTakesANegativeNumberAsItsArgument()
    {
        Assert.Equal("stepTab -1\nstepTab 1", RunActions("stepTab -1\nstepTab 1"));
        Assert.Equal("go -2.5 3", RunActions("go -2.5 3"));
    }

    // new "name" number: the switch reaches newDoc; without it newDoc is told not to number; another word is a mistake.
    [Fact]
    public void NewTakesTheNumberSwitch()
    {
        string Run(string text)
        {
            var engine = new Jint.Engine();
            engine.Execute(Source);
            engine.SetValue("text", text);
            engine.Execute("""
                var out = [];
                const env = { newDoc(name, number) { out.push(name + ' ' + number); } };
                const program = macroProgram(text, {});
                if (program.problems.length) out.push(program.problems.map(p => p.message).join('; '));
                else runMacro(program, env);
                """);
            engine.Advanced.ProcessTasks();
            return engine.Evaluate("out.join('\\n')").ToString();
        }
        Assert.Equal("a true", Run("new \"a\" number"));
        Assert.Equal("a true", Run("new \"a\" NUMBER"));
        Assert.Equal("a false", Run("new \"a\""));
        Assert.Equal("\"nr\" is not expected here", Run("new \"a\" nr"));
    }

    // A run with message, ask, type and actions noted, a line each ("ask text | button | button"); ask answers
    // `answer` when it has buttons, else OK (as the host); a mistake or an error as its message.
    static string RunAsk(string text, string answer)
    {
        var engine = new Jint.Engine();
        engine.Execute(Source);
        engine.SetValue("text", text);
        engine.SetValue("answer", answer);
        engine.Execute("""
            var out = [];
            const env = {
              message(t) { out.push('message ' + t); },
              ask(t, buttons) { out.push(['ask ' + t, ...buttons].join(' | ')); return buttons.length ? answer : 'OK'; },
              type(t) { out.push('type ' + t); },
              action(name) { out.push(name); },
              endMessage(t) { out.push('end ' + t); },
            };
            const program = macroProgram(text, {});
            const errors = program.problems.filter(p => p.severity === 'error');
            if (errors.length) out.push(errors.map(p => p.message).join('; '));
            else runMacro(program, env).then(r => { if (r.error) out.push('error ' + r.error.message); });
            """);
        engine.Advanced.ProcessTasks();
        return engine.Evaluate("out.join('\\n')").ToString();
    }

    [Fact]
    public void MessageAndMessageboxShowTheirTextAndTheMacroGoesOn()
    {
        Assert.Equal("message Found 3\nask Done\nnext", RunAsk("set $n = 3\nmessage \"Found \" & $n\nmessagebox \"Done\"\nnext", ""));
    }

    [Fact]
    public void AskPutsTheButtonUsedInItsVariable()
    {
        Assert.Equal("ask Replace 2 times? | Yes | No\ntype No", RunAsk("ask $go \"Replace \" & 2 & \" times?\" \"Yes\" \"No\"\ntype $go", "No"));
        Assert.Equal("ask Sure? | Yes\ntype []", RunAsk("ask $go \"Sure?\" \"Yes\"\ntype \"[\" & $go & \"]\"", ""));   // closed: ""
        Assert.Equal("ask Sure?\ntype OK", RunAsk("ask $go \"Sure?\"\ntype $go", ""));   // no buttons: a messagebox
    }

    [Fact]
    public void AVariableSetByAskGivesNoWarningWhenRead()
    {
        var engine = new Jint.Engine();
        engine.Execute(Source);
        engine.SetValue("text", "ask $go \"Sure?\" \"Yes\"\ntype $go");
        Assert.Equal("[]", engine.Evaluate("JSON.stringify(macroProgram(text, {}).problems)").ToString());
    }

    [Fact]
    public void AskMessageAndMessageboxNeedTheirParts()
    {
        Assert.Contains("a variable ($name) is needed here", RunAsk("ask \"Sure?\" \"Yes\"", ""));
        Assert.Contains("ask needs a text after its variable", RunAsk("ask $a", ""));
        Assert.Contains("message needs a text", RunAsk("message", ""));
        Assert.Contains("messagebox needs a text", RunAsk("messagebox", ""));
    }

    [Fact]
    public void ABackslashOnTheLastLineIsAMistake()
    {
        var (problems, _) = Program("type \"x\" \\");
        Assert.Equal("1:9 this line goes on (\\ at its end), but no line follows", Assert.Single(problems));
    }

    // Step by step with edits (docs/plans/executed/PLAN-macro-step-live-edits.md): a run paused before every line,
    // `decide` (JavaScript: (info, n) => ..., n counting the pauses from 1) answering each pause. Noted, a line each: "p<line>"
    // per pause (" !<problem>" when the last edit or move was refused), "type <text>", "error <message>".
    // In `decide`: edit(text, map) gives { program, map } (map: old line -> new line; omitted: the same), next(n) { line }.
    static string RunStepped(string text, string decide)
    {
        var engine = new Jint.Engine();
        engine.Execute(Source);
        engine.SetValue("text", text);
        engine.Execute($$"""
            var out = [];
            const edit = (t, map) => ({ program: macroProgram(t, {}), map: map ?? (l => l) });
            const next = line => ({ line });
            const decide = {{decide}};
            let n = 0;
            const env = { type(t) { out.push('type ' + t); }, action(name) { out.push(name); } };
            const pause = info => { out.push('p' + info.line + (info.problem ? ' !' + info.problem : '')); return decide(info, ++n) ?? false; };
            runMacro(macroProgram(text, {}), env, { pause }).then(r => { if (r.error) out.push('error ' + r.error.message); });
            """);
        engine.Advanced.ProcessTasks();
        return engine.Evaluate("out.join(' | ')").ToString();
    }

    const string Abc = "type \"a\"\ntype \"b\"\ntype \"c\"";

    [Fact]
    public void ALineEditedWhilePausedRunsAsEdited()
    {
        // The paused line itself (it has not run yet), and a line further on.
        Assert.Equal("p1 | type a | p2 | type B | p3 | type c",
            RunStepped(Abc, """(i, n) => n === 2 ? edit('type "a"\ntype "B"\ntype "c"') : null"""));
        Assert.Equal("p1 | type a | p2 | type b | p3 | type C",
            RunStepped(Abc, """(i, n) => n === 1 ? edit('type "a"\ntype "b"\ntype "C"') : null"""));
    }

    [Fact]
    public void LinesInsertedAboveKeepThePausedLineAndVariablesKeepTheirValues()
    {
        Assert.Equal("p1 | p2 | type 1 | p5 | type 1!",
            RunStepped("set $n = 1\ntype $n\ntype $n",
                """(i, n) => n === 2 ? edit('type "x"\ntype "y"\nset $n = 1\ntype $n\ntype $n & "!"', l => l + 2) : null"""));
    }

    [Fact]
    public void ACallerFinishesItsLineAsItWasThenGoesOnInTheEditedText()
    {
        const string f = "set $x = f()\ntype $x\nfunction f()\n  type \"in\"\n  return \"r\"\nendfunction";
        Assert.Equal("p1 | p4 | type in | p5 | p2 | type r!",
            RunStepped(f, """(i, n) => n === 2 ? edit('set $x = f() & "?"\ntype $x & "!"\nfunction f()\n  type "in"\n  return "r"\nendfunction') : null"""));
    }

    [Fact]
    public void AnEditWithErrorsIsNotTakenInAndTheRunStaysWhereItIs()
    {
        Assert.Equal("p1 | type a | p2 | p2 !line 2: this text has no end quote | type b | p3 | type c",
            RunStepped(Abc, """(i, n) => n === 2 ? edit('type "a"\ntype "b\ntype "c"') : null"""));
    }

    [Fact]
    public void ARunningProcedureThatIsGoneIsNotTakenIn()
    {
        const string f = "p\ntype \"end\"\nprocedure p\n  type \"in\"\nendprocedure";
        Assert.Equal("p1 | p4 | p4 !p is running, but it is gone | type in | p2 | type end",
            RunStepped(f, """(i, n) => n === 2 ? edit('p2\ntype "end"\nprocedure p2\n  type "in"\nendprocedure') : null"""));
        Assert.Equal("p1 | p4 | p4 !p is running at line 4, but that line is gone | type in | p2 | type end",
            RunStepped(f, """(i, n) => n === 2 ? edit('p\ntype "end"\nprocedure p\nendprocedure', l => l === 4 ? null : l) : null"""));
    }

    [Fact]
    public void ASwitchBeingTestedKeepsItsValueWhenItsCodeMoves()
    {
        const string s = "set $a = 2\nswitch $a\ncase 1\n  type \"one\"\ncase 2\n  type \"two\"\nendswitch";
        // Paused at case 1 (line 3); after the edit everything is a line further on.
        Assert.Equal("p1 | p2 | p3 | p6 | p7 | type two",
            RunStepped(s, """(i, n) => n === 3 ? edit('type "x"\nset $a = 2\nswitch $a\ncase 1\n  type "one"\ncase 2\n  type "two"\nendswitch', l => l + 1) : null"""));
    }

    [Fact]
    public void AJumpOfALineWhoseCallTookEditsInLandsInTheEditedCode()
    {
        const string s = "if f() then\n  type \"yes\"\nelse\n  type \"no\"\nendif\nfunction f()\n  return \"\"\nendfunction";
        // Paused in f (line 7); f gives "": the else, at its line after the edit.
        Assert.Equal("p1 | p7 | p5 | type no",
            RunStepped(s, """(i, n) => n === 2 ? edit('type "x"\nif f() then\n  type "yes"\nelse\n  type "no"\nendif\nfunction f()\n  return ""\nendfunction', l => l + 1) : null"""));
    }

    [Fact]
    public void SetNextLineRunsALineAgainWithoutRunningAnything()
    {
        Assert.Equal("p1 | type a | p2 | type b | p3 | p2 | type b | p3 | type c",
            RunStepped(Abc, "(i, n) => n === 3 ? next(2) : null"));
        // From a line without a step (a comment): the next line with one.
        Assert.Equal("p1 | p3 | type b",
            RunStepped("type \"a\"\n# note\ntype \"b\"", "(i, n) => n === 1 ? next(2) : null"));
    }

    [Fact]
    public void SetNextLineStaysInsideWhatIsRunning()
    {
        const string f = "p\ntype \"end\"\nprocedure p\n  type \"in\"\nendprocedure";
        Assert.Equal("p1 | p4 | p4 !set next line stays inside p | type in | p2 | type end",
            RunStepped(f, "(i, n) => n === 2 ? next(1) : null"));
        Assert.Equal("p1 | p1 !set next line stays inside the macro: line 4 is in p | p4 | type in | p2 | type end",
            RunStepped(f, "(i, n) => n === 1 ? next(4) : null"));
        Assert.Equal("p1 | type a | p2 | p2 !nothing runs after line 9 in the macro | type b | p3 | type c",
            RunStepped(Abc, "(i, n) => n === 2 ? next(9) : null"));
    }

    // jsonGet, jsonRemove, jsonType on $j, this JSON; the run's typed text (RunAsk).
    const string Bank = """{"data":{"iban":"NL01","_links":{"self":"x"}},"items":[{"amount":12.5,"_links":1},{"amount":"8.00"},{"name":"c"}],"_links":{"next":"y"}}""";
    static string RunJson(string lines) => RunAsk("set $j = \"" + Bank.Replace("\"", "\\\"") + "\"\n" + lines, "");
    static string Compact(string json) => JsonSerializer.Serialize(JsonDocument.Parse(json).RootElement);

    [Fact]
    public void JsonGetGivesTheValueAtAPathWithListNumbers()
    {
        Assert.Equal("type NL01", RunJson("type jsonGet($j, \"data.iban\")"));
        Assert.Equal("type 12.5", RunJson("type jsonGet($j, \"items.0.amount\")"));
        Assert.Equal("type 8.00", RunJson("type jsonGet($j, \"items.1.amount\")"));
        Assert.Equal("type <>", RunJson("type \"<\" & jsonGet($j, \"items.2.amount\") & jsonGet($j, \"items.9\") & jsonGet($j, \"nope\") & \">\""));
        Assert.Equal("""{"self":"x"}""", Compact(RunJson("type jsonGet($j, \"data._links\")")[5..]));
    }

    [Fact]
    public void JsonGetThroughAListGivesEachFullPathWithItsValue()
    {
        Assert.Equal("""[["items.0.amount",12.5],["items.1.amount","8.00"]]""", Compact(RunJson("type jsonget($j, \"items.amount\")")[5..]));
        var nested = RunAsk("set $j = \"{\\\"o\\\":[{\\\"l\\\":[{\\\"p\\\":1},{\\\"p\\\":2}]},{\\\"l\\\":[{\\\"p\\\":3}]}]}\"\ntype jsonGet($j, \"o.l.p\")", "");
        Assert.Equal("""[["o.0.l.0.p",1],["o.0.l.1.p",2],["o.1.l.0.p",3]]""", Compact(nested[5..]));
    }

    [Fact]
    public void JsonTypeSaysWhatJsonGetGives()
    {
        Assert.Equal("type string number object array list .", RunJson(
            "type jsonType($j, \"data.iban\") & \" \" & jsonType($j, \"items.0.amount\") & \" \" & jsonType($j, \"data\") & \" \" & " +
            "jsonType($j, \"items\") & \" \" & jsonType($j, \"items.amount\") & \" \" & jsonType($j, \"nope\") & \".\""));
    }

    [Fact]
    public void JsonRemoveTakesOutThePathOnlyAndThroughAListFromEveryRecord()
    {
        var top = JsonDocument.Parse(RunJson("type jsonRemove($j, \"_links\")")[5..]).RootElement;
        Assert.False(top.TryGetProperty("_links", out _));
        Assert.True(top.GetProperty("data").TryGetProperty("_links", out _));
        var data = JsonDocument.Parse(RunJson("type jsonRemove($j, \"data._links\")")[5..]).RootElement;
        Assert.False(data.GetProperty("data").TryGetProperty("_links", out _));
        Assert.True(data.TryGetProperty("_links", out _));
        Assert.Equal("""[{"amount":12.5},{"amount":"8.00"},{"name":"c"}]""",
            Compact(RunJson("type jsonGet(jsonRemove($j, \"items._links\"), \"items\")")[5..]));
        Assert.Equal("""[{"amount":"8.00"},{"name":"c"}]""", Compact(RunJson("type jsonGet(jsonRemove($j, \"items.0\"), \"items\")")[5..]));
        Assert.Equal("type same", RunJson("if jsonRemove($j, \"data.nope\") = $j then type \"same\""));
    }

    [Fact]
    public void ATextThatIsNotJsonStopsTheMacro()
    {
        Assert.StartsWith("error jsonGet: the text is not JSON", RunAsk("type jsonGet(\"{a\", \"a\")", ""));
    }

    // A bank's transactions: two lists in transactions, a list of fees in each booked record.
    const string Trans = """{"transactions":{"booked":[{"id":"a","fees":[1,2]},{"id":"b","fees":[]}],"pending":[{"id":"c","fees":[3]}],"note":"x"}}""";
    static string RunTrans(string lines) => RunAsk("set $j = \"" + Trans.Replace("\"", "\\\"") + "\"\n" + lines, "");

    [Fact]
    public void JsonGetArrayCountGivesTheItemsOfAListAndOfEveryListFoundTogether()
    {
        Assert.Equal("type 2", RunTrans("type jsonGetArrayCount($j, \"transactions.booked\")"));
        Assert.Equal("type 0", RunTrans("type jsonGetArrayCount($j, \"transactions.booked.1.fees\")"));
        Assert.Equal("type 2", RunTrans("type jsonGetArrayCount($j, \"transactions.booked.fees\")"));   // through the records
        Assert.Equal("type 3", RunTrans("type jsonGetArrayCount($j, \"*.fees\")"));
        Assert.Equal("type <>", RunTrans("type \"<\" & jsonGetArrayCount($j, \"transactions.note\") & jsonGetArrayCount($j, \"nope\") & \">\""));
    }

    [Fact]
    public void JsonPlaceArrayCountPutsTheCountRightBeforeEachList()
    {
        var one = RunTrans("type jsonPlaceArrayCount($j, \"transactions.booked\", \"_\", \"_count\")");
        Assert.Equal("_booked_count,booked,pending,note", Keys(one, "transactions"));
        Assert.Equal("2", JsonDocument.Parse(one[5..]).RootElement.GetProperty("transactions").GetProperty("_booked_count").GetRawText());
        // Through the records and with a *: every list found, each in its own object.
        var fees = RunTrans("type jsonPlaceArrayCount($j, \"*.fees\", \"\", \"Count\")");
        Assert.Equal("id,feesCount,fees", Keys(fees, "transactions.booked.0"));
        Assert.Equal("""[["transactions.booked.0.feesCount",2],["transactions.booked.1.feesCount",0],["transactions.pending.0.feesCount",1]]""",
            Compact(RunAsk("set $j = \"" + Compact(fees[5..]).Replace("\"", "\\\"") + "\"\ntype jsonGet($j, \"*.feesCount\")", "")[5..]));
        // Again: the count replaced, not added twice; no list there: the text as it was.
        var twice = RunAsk("set $j = \"" + Compact(one[5..]).Replace("\"", "\\\"") + "\"\ntype jsonPlaceArrayCount($j, \"transactions.booked\", \"_\", \"_count\")", "");
        Assert.Equal("_booked_count,booked,pending,note", Keys(twice, "transactions"));
        Assert.Equal("type " + Trans, RunTrans("type jsonPlaceArrayCount($j, \"transactions.note\", \"_\", \"_count\")"));
        Assert.StartsWith("error jsonPlaceArrayCount: give a prefix or a suffix", RunTrans("type jsonPlaceArrayCount($j, \"transactions.booked\", \"\", \"\")"));
    }

    // The keys of the object at `path` in the typed JSON, in order.
    static string Keys(string typed, string path = "")
    {
        var e = JsonDocument.Parse(typed[5..]).RootElement;
        foreach (var step in path.Split('.', StringSplitOptions.RemoveEmptyEntries))
            e = e.ValueKind == JsonValueKind.Array ? e[int.Parse(step)] : e.GetProperty(step);
        return string.Join(",", e.EnumerateObject().Select(p => p.Name));
    }

    [Fact]
    public void JsonAppendAndPrependAddAKeyAtTheBottomOrTheTop()
    {
        Assert.Equal("data,items,_links,status", Keys(RunJson("type jsonAppend($j, \"status\", \"checked\")")));
        Assert.Equal("status,data,items,_links", Keys(RunJson("type jsonPrepend($j, \"status\", \"checked\")")));
        Assert.Equal("type checked", RunJson("type jsonGet(jsonAppend($j, \"status\", \"checked\"), \"status\")"));
        Assert.Equal("tag,amount,_links", Keys(RunJson("type jsonPrepend($j, \"items.0.tag\", \"first\")"), "items.0"));
        Assert.Equal("_links,amount", Keys(RunJson("type jsonAppend($j, \"items.0.amount\", \"1\")"), "items.0"));
        Assert.Equal("type 1", RunJson("type jsonGet(jsonAppend($j, \"items.0.amount\", \"1\"), \"items.0.amount\")"));
    }

    [Fact]
    public void JsonAppendThroughAListAddsToEveryRecordAndToAListAddsAnItem()
    {
        Assert.Equal("""[["items.0.seen","yes"],["items.1.seen","yes"],["items.2.seen","yes"]]""",
            Compact(RunJson("type jsonGet(jsonAppend($j, \"items.seen\", \"yes\"), \"items.seen\")")[5..]));
        Assert.Equal("""[{"amount":12.5,"_links":1},{"amount":"8.00"},{"name":"c"},{"amount":1}]""",
            Compact(RunJson("type jsonGet(jsonAppend($j, \"items\", \"{\\\"amount\\\": 1}\"), \"items\")")[5..]));
        Assert.Equal("""[{"amount":1},{"amount":12.5,"_links":1},{"amount":"8.00"},{"name":"c"}]""",
            Compact(RunJson("type jsonGet(jsonPrepend($j, \"items\", \"{\\\"amount\\\": 1}\"), \"items\")")[5..]));
    }

    [Fact]
    public void JsonAppendWithNoObjectToAddToStopsTheMacro()
    {
        Assert.Equal("error jsonAppend: no object at \"data.nope\" to add tag to", RunJson("type jsonAppend($j, \"data.nope.tag\", \"x\")"));
        Assert.StartsWith("error jsonAppend's value: the text is not JSON", RunJson("type jsonAppend($j, \"items\", \"{bad\")"));
    }

    [Fact]
    public void StopWithATextGivesItAsTheMessageAtTheEnd()
    {
        Assert.Equal("type a\nend Done: 2 items", RunAsk("set $n = 2\ntype \"a\"\nstop \"Done: \" & $n & \" items\"\ntype \"b\"", ""));
        Assert.Equal("type a", RunAsk("type \"a\"\nstop\ntype \"b\"", ""));
        Assert.Empty(Program("if 1 = 1 then stop \"x\"\ntype \"b\"").Problems);
    }

    [Fact]
    public void AStarInAJsonPathIsAnyDepth()
    {
        Assert.Equal("""{"data":{"iban":"NL01"},"items":[{"amount":12.5},{"amount":"8.00"},{"name":"c"}]}""",
            Compact(RunJson("type jsonRemove($j, \"*._links\")")[5..]));
        Assert.Equal("""[["_links",{"next":"y"}],["data._links",{"self":"x"}],["items.0._links",1]]""",
            Compact(RunJson("type jsonGet($j, \"*._links\")")[5..]));
        Assert.Equal("""[["data._links.self","x"]]""", Compact(RunJson("type jsonGet($j, \"data.*.self\")")[5..]));
        Assert.Equal("type list", RunJson("type jsonType($j, \"*.iban\")"));
        Assert.Equal("{}", Compact(RunJson("type jsonRemove($j, \"*\")")[5..]));
    }

    [Fact]
    public void ReplaceRegexReplacesEveryMatchWithItsGroups()
    {
        Assert.Equal("type a/authorisations/3fa...fa6/x and /authorisations/ABC...DEF",
            RunAsk("set $u = \"a/authorisations/3fa85f64-5717-4562-b3fc-2c963f66afa6/x and /authorisations/ABC45678901234567890123456789DEF\"\n" +
                   "type replaceRegex($u, \"/authorisations/([0-9a-fA-F]{3})[0-9a-fA-F-]{26,30}([0-9a-fA-F]{3})\", \"/authorisations/$1...$2\")", ""));
        Assert.Equal("type a#b#", RunAsk("type replaceRegex(\"a1b22\", \"\\\\d+\", \"#\")", ""));
        Assert.StartsWith("error replaceRegex: not a regular expression", RunAsk("type replaceRegex(\"a\", \"(\", \"\")", ""));
    }

    [Fact]
    public void LocalTimeTurnsADateWithAZoneIntoThisComputersTime()
    {
        static string Local(string iso) => DateTimeOffset.Parse(iso).ToLocalTime().ToString("yyyy-MM-dd HH:mm:ss");
        Assert.Equal("type " + Local("2024-05-01T12:34:56Z"), RunAsk("type localTime(\"2024-05-01T12:34:56.789Z\")", ""));
        Assert.Equal("type " + Local("2024-01-15T23:30:00+02:00"), RunAsk("type localTime(\"2024-01-15 23:30+0200\")", ""));
        Assert.Equal("type 2024-05-01T12:34:56|x|", RunAsk("type localTime(\"2024-05-01T12:34:56\") & \"|\" & localTime(\"x\") & \"|\" & localTime(\"\")", ""));
    }

    // A macro's note: its ## lines before the first step (# comments and empty lines passed over), without the ##.
    [Theory]
    [InlineData("## Lists the connections.\n## Needs **JSON**.\nscreen off", "Lists the connections.\nNeeds **JSON**.")]
    [InlineData("# private\n\n## One\n# also private\n##\n##   - two\nset $a = 1\n## not the note", "One\n\n  - two")]
    [InlineData("  ## indented\r\ntype \"x\"", "indented")]
    [InlineData("# only comments\ntype \"x\"\n## after a step", "")]
    [InlineData("", "")]
    public void TheNoteIsTheHashHashLinesAtTheTop(string text, string note)
    {
        var engine = new Jint.Engine();
        engine.Execute(Source);
        engine.SetValue("text", text);
        Assert.Equal(note, engine.Evaluate("macroNote(text)").ToString());
        Assert.Equal("[]", engine.Evaluate("JSON.stringify(macroProgram(text, {}).problems)").ToString());   // a comment to the macro
    }
}
