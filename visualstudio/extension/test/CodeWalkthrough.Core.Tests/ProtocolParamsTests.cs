using CodeWalkthrough.Core.Protocol;
using CodeWalkthrough.Core.Storage;
using Newtonsoft.Json.Linq;
using Xunit;

namespace CodeWalkthrough.Core.Tests;

public sealed class ProtocolParamsTests {
  [Fact]
  public void EditorShowReadsSpansAndReveal() {
    var request = EditorShowRequest.From(JObject.Parse("""
            {"file":"C:/src/a.cs","step":{"startLine":3,"endLine":9},"focus":{"startLine":5,"endLine":5},"reveal":"top"}
            """))!;
    Assert.Equal(@"C:\src\a.cs", request.File);
    Assert.Equal(3, request.Step!.StartLine);
    Assert.Same(request.Focus, request.Target);
    Assert.Equal(RevealMode.Top, request.Reveal);
  }

  [Fact]
  public void EditorShowWithoutFocusTargetsTheStep() {
    var request = EditorShowRequest.From(JObject.Parse("""
            {"file":"C:/a.cs","step":{"startLine":1,"endLine":2},"focus":null,"reveal":"center"}
            """))!;
    Assert.Null(request.Focus);
    Assert.Same(request.Step, request.Target);
    Assert.Equal(RevealMode.Center, request.Reveal);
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
  public void PickerReadsProvidersAndVoices() {
    var providers = PickerOption.FromProviders(JArray.Parse("""[{"id":"anthropic","displayName":"Anthropic"},{"displayName":"no id"}]"""));
    Assert.Equal("anthropic", Assert.Single(providers).Value);

    var voices = JObject.Parse("""
            {"current":"en-US-AriaNeural","voices":[{"name":"en-US-AriaNeural","displayName":"Aria","locale":"en-US","gender":"Female"}]}
            """);
    var voice = Assert.Single(PickerOption.FromVoices(voices));
    Assert.Equal("Aria  en-US  Female", voice.Text);
    Assert.Equal("en-US-AriaNeural", PickerOption.CurrentVoice(voices));
    Assert.True(voice.Matches("aria"));
    Assert.False(voice.Matches("guy"));
    Assert.Null(PickerOption.CurrentVoice(JObject.Parse("""{"current":null,"voices":[]}""")));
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
