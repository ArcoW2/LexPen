namespace LexPen.Tests;

public class RecentListTests
{
    [Fact]
    public void PushPutsOnTopWithoutDoubles()
    {
        var list = RecentList.Push([@"C:\a.md", @"C:\b.md"], @"C:\B.md");
        Assert.Equal([@"C:\B.md", @"C:\a.md"], list);
    }

    [Fact]
    public void PushKeepsAtMostFifteen()
    {
        var list = Enumerable.Range(1, 15).Select(i => $@"C:\{i}.md").ToList();
        list = RecentList.Push(list, @"C:\new.md");
        Assert.Equal(RecentList.Max, list.Count);
        Assert.Equal(@"C:\new.md", list[0]);
        Assert.DoesNotContain(@"C:\15.md", list);
    }

    [Fact]
    public void AppendAddsAtTheEndOnceAndHasNoLimit()
    {
        var list = Enumerable.Range(1, 20).Select(i => $@"C:\{i}.md").ToList();
        list = RecentList.Append(list, @"C:\new.md");
        Assert.Equal(21, list.Count);
        Assert.Equal(@"C:\new.md", list[^1]);
        Assert.Same(list, RecentList.Append(list, @"c:\NEW.md"));   // already in it: unchanged
    }

    [Fact]
    public void UniqueKeepsYourOrderWithoutDoubles()
    {
        Assert.Equal([@"C:\b", @"C:\a", @"D:\c"], RecentList.Unique([@"C:\b", @"C:\a", @"c:\B", "", @"D:\c", " "]));
    }

    [Fact]
    public void RemoveIgnoresCase()
    {
        Assert.Equal([@"C:\a.md"], RecentList.Remove([@"C:\a.md", @"C:\b.md"], @"c:\B.MD"));
    }

    // The hidden favourites (favourites-hidden.json): only the ones still in the list, in its order and spelling.
    [Fact]
    public void WithinKeepsTheHiddenOnesThatAreStillInTheList()
    {
        Assert.Equal([@"C:\B.md", @"C:\d.md"], RecentList.Within([@"c:\d.md", @"c:\b.md", @"C:\gone.md"], [@"C:\a.md", @"C:\B.md", @"C:\d.md"]));
        Assert.Empty(RecentList.Within([@"C:\gone.md"], [@"C:\a.md"]));
    }

    // web/favourites.js favouriteItems under Jint, the host's lists from a stand-in: the labels of File > Favourite files.
    [Fact]
    public void AHiddenFavouriteIsLeftOutOfTheMenuButIsStillAFavourite()
    {
        var engine = new Jint.Engine();
        engine.Execute(File.ReadAllText(Path.Combine(AppHost.FindProjectFolder(AppContext.BaseDirectory, "web")!, "favourites.js")));
        engine.Execute("""
            var out = 'pending';
            const host = () => Promise.resolve({ favourites: [{ path: 'C:/a.md', exists: true }, { path: 'C:/b.md', exists: true, hidden: true }], favouriteFolders: [] });
            const nameOf = p => p.split('/').pop(), dirOf = p => p.slice(0, p.lastIndexOf('/'));
            const samePath = (a, b) => a.toLowerCase() === b.toLowerCase(), activeDoc = () => ({ path: 'C:/b.md' }), state = {};
            favouriteItems('files').then(items => { out = items.map(i => typeof i === 'string' ? i : i.label).join('|') + ' / ' + isFavourite('C:/B.md'); });
            """);
        engine.Advanced.ProcessTasks();
        Assert.Equal("a.md|-|&Remove current file|Add a file...|&Manage... / true", engine.Evaluate("out").ToString());
    }
}
