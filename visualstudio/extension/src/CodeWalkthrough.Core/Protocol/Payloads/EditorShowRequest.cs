using CodeWalkthrough.Core.Selection;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>The params of <c>editor/show</c>: the file, its two lights and where to scroll.</summary>
public sealed class EditorShowRequest {
  private const string REVEAL_TOP = "top";

  private EditorShowRequest(string file, LineSpan? step, LineSpan? focus, RevealMode reveal) {
    File = file;
    Step = step;
    Focus = focus;
    Reveal = reveal;
  }

  /// <summary>The file as a Windows path.</summary>
  public string File {
    get;
  }

  public LineSpan? Step {
    get;
  }

  public LineSpan? Focus {
    get;
  }

  public RevealMode Reveal {
    get;
  }

  /// <summary>The span scrolled into view: the sentence when there is one, else the step.</summary>
  public LineSpan? Target => Focus ?? Step;

  public static EditorShowRequest? From(JObject parameters) {
    var file = parameters.Value<string>(ParameterNames.FILE);
    if (string.IsNullOrEmpty(file)) {
      return null;
    }

    var reveal = parameters.Value<string>(ParameterNames.REVEAL) == REVEAL_TOP ? RevealMode.Top : RevealMode.Center;
    return new EditorShowRequest(
        PathFormat.ToWindows(file!),
        LineSpan.From(parameters[ParameterNames.STEP]),
        LineSpan.From(parameters[ParameterNames.FOCUS]),
        reveal);
  }
}
