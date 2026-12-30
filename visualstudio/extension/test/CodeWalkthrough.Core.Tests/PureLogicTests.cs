using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.Core.Selection;
using CodeWalkthrough.Core.Storage;
using CodeWalkthrough.Core.Theme;
using CodeWalkthrough.Core.Web;
using Newtonsoft.Json.Linq;
using Xunit;

namespace CodeWalkthrough.Core.Tests;

public sealed class PureLogicTests {
  private static readonly ThemeFont EnvironmentFont = new("Segoe UI", 12);
  private static readonly ThemeFont EditorFont = new("Cascadia Mono", 13.5);

  [Fact]
  public void StartCarriesTheRootTheVersionAndTheUiLanguage() {
    var parameters = ExtensionMessages.Start(@"C:/src/App", "1.2.3", "he-IL");
    Assert.Equal("C:/src/App", parameters.Value<string>("root"));
    Assert.Equal("1.2.3", parameters.Value<string>("version"));
    Assert.Equal("he-IL", parameters.Value<string>("locale"));
  }

  [Theory]
  [InlineData("he-IL", true, "rtl")]
  [InlineData("en-US", false, "ltr")]
  public void PageLocaleScriptSetsTheLanguageTheDirectionAndTheTitle(string language, bool isRightToLeft, string direction) {
    var script = PageLocaleScript.Build(language, isRightToLeft, "Chat \"quoted\"");
    Assert.Contains($"root.lang = \"{language}\"", script);
    Assert.Contains($"root.dir = \"{direction}\"", script);
    Assert.Contains("document.title = \"Chat \\\"quoted\\\"\"", script);
  }

  [Fact]
  public void AskCarriesForwardSlashedPathAndLines() {
    var selection = new EditorSelection(@"C:\src\App\Program.cs", 10, 40, 2, 5, 0);
    var payload = ExtensionMessages.Ask(selection)["selection"]!;
    Assert.Equal("C:/src/App/Program.cs", payload.Value<string>("file"));
    Assert.Equal(2, payload.Value<int>("startLine"));
    Assert.Equal(5, payload.Value<int>("endLine"));
    Assert.True(payload.Value<bool>("isEndAtLineStart"));
  }

  [Fact]
  public void AskWithoutSelectionIsNull() {
    Assert.Null(new EditorSelection(@"C:\a.cs", 4, 4, 1, 1, 3).ToJson());
    Assert.Null(new EditorSelection(null, 0, 4, 0, 0, 4).ToJson());
    Assert.Equal(JTokenType.Null, ExtensionMessages.Ask(null)["selection"]!.Type);
  }

  [Fact]
  public void AskEndingMidLineIsNotAtLineStart() {
    var selection = new EditorSelection(@"C:\a.cs", 0, 9, 0, 1, 3).ToJson()!;
    Assert.False(selection.Value<bool>("isEndAtLineStart"));
  }

  [Theory]
  [InlineData("https://example.com/a", true)]
  [InlineData("http://example.com", true)]
  [InlineData("file:///C:/Windows/notepad.exe", false)]
  [InlineData("javascript:alert(1)", false)]
  [InlineData("vscode://settings", false)]
  [InlineData("relative/path", false)]
  [InlineData(null, false)]
  public void OnlyHttpUrlsAreOpenable(string? url, bool isOpenable) =>
      Assert.Equal(isOpenable, ExternalUrl.IsOpenable(url));

  [Theory]
  [InlineData("https://code-walkthrough.local/chat.html", true)]
  [InlineData("https://CODE-WALKTHROUGH.local/step.js", true)]
  [InlineData("http://code-walkthrough.local/chat.html", false)]
  [InlineData("https://code-walkthrough.local.evil.com/", false)]
  public void VirtualHostRecognisesItsOwnUrls(string url, bool isInside) =>
      Assert.Equal(isInside, VirtualHost.Contains(url));

  [Fact]
  public void PageUrlsAreOnTheVirtualHost() {
    Assert.Equal("https://code-walkthrough.local/chat.html", VirtualHost.PageUrl(PageName.Chat).ToString());
    Assert.Equal("https://code-walkthrough.local/step.html", VirtualHost.PageUrl(PageName.Step).ToString());
  }

  [Fact]
  public void PageNamesRoundTrip() {
    foreach (var page in new[] { PageName.Chat, PageName.Step }) {
      Assert.Equal(page, PageNames.Parse(PageNames.ToWire(page)));
    }

    Assert.Null(PageNames.Parse("other"));
  }

  [Fact]
  public void CssColorPrintsAlphaOnlyWhenTranslucent() {
    Assert.Equal("#1f1f1f", new CssColor(255, 0x1f, 0x1f, 0x1f).ToString());
    Assert.Equal("#ea5c0055", new CssColor(0x55, 0xea, 0x5c, 0x00).ToString());
  }

  [Fact]
  public void ThemeKindFollowsBackgroundAndContrast() {
    Assert.Equal(ThemeKind.Dark, ThemeKinds.Classify(new CssColor(255, 0x1f, 0x1f, 0x1f), false));
    Assert.Equal(ThemeKind.Light, ThemeKinds.Classify(new CssColor(255, 0xf5, 0xf5, 0xf5), false));
    Assert.Equal(ThemeKind.HighContrast, ThemeKinds.Classify(new CssColor(255, 0xf5, 0xf5, 0xf5), true));
    Assert.Equal("vscode-high-contrast", ThemeKinds.BodyClass(ThemeKind.HighContrast));
  }

  [Fact]
  public void TableCoversEveryHarnessVariableOnce() {
    var names = ThemeVariableTable.Colors.Select(variable => variable.Name).ToArray();
    Assert.Equal(names.Length, names.Distinct().Count());
    Assert.All(names, name => Assert.StartsWith("--vscode-", name));
    Assert.Contains("--vscode-editor-findMatchHighlightBackground", names);
  }

  [Fact]
  public void HighContrastOnlyVariablesAppearOnlyInHighContrast() {
    static CssColor Read(ThemeVariable variable) => new(255, 1, 2, 3);
    var dark = ThemeScript.Variables(ThemeKind.Dark, Read, EnvironmentFont, EditorFont);
    var contrast = ThemeScript.Variables(ThemeKind.HighContrast, Read, EnvironmentFont, EditorFont);
    Assert.DoesNotContain("--vscode-contrastBorder", dark.Keys);
    Assert.Equal("#010203", contrast["--vscode-contrastBorder"]);
    Assert.Equal("'Segoe UI', 'Segoe UI', system-ui, sans-serif", dark[FontVariableNames.FONT_FAMILY]);
    Assert.Equal("13.5px", dark[FontVariableNames.EDITOR_FONT_SIZE]);
  }

  [Fact]
  public void ThemeScriptCarriesCssAndBodyClass() {
    var variables = new Dictionary<string, string> { ["--vscode-foreground"] = "#cccccc" };
    Assert.Equal(":root { --vscode-foreground: #cccccc; }", ThemeScript.RootCss(variables));
    var script = ThemeScript.Build(variables, ThemeKind.Light);
    Assert.Contains("\"vscode-light\"", script);
    Assert.Contains("--vscode-foreground: #cccccc;", script);
    Assert.Contains(ThemeScript.STYLE_ELEMENT_ID, script);
  }

  [Fact]
  public void BridgeScriptListensForTheSentEvent() =>
      Assert.Contains("\"walkthrough:sent\"", PageBridgeScript.SOURCE);

  [Fact]
  public void SecretFileNamesAreStableHashes() {
    var name = SecretFileName.For("codeWalkthrough.apiKey.anthropic");
    Assert.Equal(name, SecretFileName.For("codeWalkthrough.apiKey.anthropic"));
    Assert.NotEqual(name, SecretFileName.For("codeWalkthrough.apiKey.openai"));
    Assert.Matches("^[0-9a-f]{64}\\.bin$", name);
  }

  [Fact]
  public void PathsCompareIgnoringSlashAndCase() {
    Assert.True(PathFormat.AreSame("C:/Src/a.cs", @"c:\src\A.cs"));
    Assert.False(PathFormat.AreSame("C:/src/a.cs", @"C:\src\b.cs"));
    Assert.False(PathFormat.AreSame(null, @"C:\src\b.cs"));
  }

  [Fact]
  public void InstallLayoutPlacesHostAndPages() {
    Assert.Equal(Path.Combine("X", "host", "CodeWalkthroughHost.exe"), InstallLayout.HostExecutable("X"));
    Assert.Equal(Path.Combine("X", "pages"), InstallLayout.PagesFolder("X"));
  }
}
