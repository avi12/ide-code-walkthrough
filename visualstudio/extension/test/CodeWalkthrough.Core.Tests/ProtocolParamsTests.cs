using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.Core.Storage;
using Newtonsoft.Json.Linq;
using Xunit;

namespace CodeWalkthrough.Core.Tests;

public sealed class ProtocolParamsTests {
  [Fact]
  public void EditorShowReadsSpans() {
    var request = EditorShowRequest.From(JObject.Parse("""
            {"file":"C:/src/a.cs","step":{"startLine":3,"endLine":9},"focus":{"startLine":5,"endLine":5}}
            """))!;
    Assert.Equal(@"C:\src\a.cs", request.File);
    Assert.Equal(3, request.Step!.StartLine);
    Assert.Same(request.Focus, request.Target);
  }

  [Fact]
  public void EditorShowWithoutFocusTargetsTheStep() {
    var request = EditorShowRequest.From(JObject.Parse("""
            {"file":"C:/a.cs","step":{"startLine":1,"endLine":2},"focus":null}
            """))!;
    Assert.Null(request.Focus);
    Assert.Same(request.Step, request.Target);
    Assert.Null(EditorShowRequest.From([]));
  }

  [Fact]
  public void SpanContainsItsInclusiveLines() {
    var span = new LineSpan(2, 4);
    Assert.True(span.Contains(2));
    Assert.True(span.Contains(4));
    Assert.False(span.Contains(5));
    Assert.Equal(7, new LineSpan(7, 3).EndLine);
  }

  [Fact]
  public void ContextDefaultsMissingFlagsToFalse() {
    var context = WalkthroughContext.From(JObject.Parse("""{"canNext":true}"""));
    Assert.True(context.CanNext);
    Assert.False(context.CanPrevious);
    Assert.False(context.IsEditorShown);
  }

  [Fact]
  public void NotificationLevels() {
    Assert.Equal(NotifyLevel.Warn, Notification.From(JObject.Parse("""{"level":"warn","message":"m"}""")).Level);
    Assert.Equal(NotifyLevel.Info, Notification.From(JObject.Parse("""{"level":"info","message":"m"}""")).Level);
  }

  [Fact]
  public void PickerReadsProviders() {
    var providers = PickerOption.FromProviders(JArray.Parse("""[{"id":"anthropic","displayName":"Anthropic"},{"displayName":"no id"}]"""));
    Assert.Equal("anthropic", Assert.Single(providers).Value);
  }

  [Fact]
  public void PickerStepsLeadToTheVoice() {
    var providers = PickerStep.From(JObject.Parse("""
            {"prompt":"Provider","current":"microsoft","isFilterable":false,"options":[
              {"value":"microsoft","label":"Microsoft","detail":"","isAvailable":true,"next":
                {"prompt":"Voice","current":null,"isFilterable":true,"options":[
                  {"value":"en-US-AriaNeural","label":"Aria","detail":"English","isAvailable":true,"next":null}]}},
              {"value":"google","label":"Google","detail":"Sign in","isAvailable":false,"next":null}]}
            """))!;
    Assert.Equal("microsoft", providers.Current);
    Assert.False(providers.IsFilterable);

    var voices = providers.After(providers.Options[0])!;
    Assert.Equal("Voice", voices.Prompt);
    Assert.Null(voices.Current);
    Assert.True(voices.IsFilterable);
    var voice = Assert.Single(voices.Options);
    Assert.Equal("Aria  English", voice.Text);
    Assert.True(voice.Matches("aria"));
    Assert.False(voice.Matches("guy"));
    Assert.Null(voices.After(voice));
  }

  [Fact]
  public void PickingAnUnavailableOptionAsksAgainAndSaysWhy() {
    var google = new PickerOption("google", "Google", "Sign in", isAvailable: false);
    var step = new PickerStep("Provider", null, false, [google]);
    var again = step.After(google)!;
    Assert.Equal("Sign in", again.Prompt);
    Assert.Equal("google", again.Current);
    Assert.Same(step.Options, again.Options);
    Assert.Null(PickerStep.From(null));
  }

  [Fact]
  public void RestartBudgetAllowsThreeRestartsPerWindow() {
    var budget = new RestartBudget();
    var start = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
    Assert.True(budget.TryRestart(start));
    Assert.True(budget.TryRestart(start.AddSeconds(1)));
    Assert.True(budget.TryRestart(start.AddSeconds(2)));
    Assert.False(budget.TryRestart(start.AddSeconds(3)));
    Assert.True(budget.TryRestart(start + RestartBudget.Window + TimeSpan.FromSeconds(1)));
  }

  [Fact]
  public void ManifestVersionComesFromIdentity() {
    const string MANIFEST = """
            <PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
              <Metadata><Identity Id="x" Version="0.3.1" Language="en-US" Publisher="p" /></Metadata>
            </PackageManifest>
            """;
    Assert.Equal("0.3.1", ManifestVersion.Read(MANIFEST));
    Assert.Equal(ManifestVersion.UNKNOWN, ManifestVersion.Read("<root />"));
  }
}
