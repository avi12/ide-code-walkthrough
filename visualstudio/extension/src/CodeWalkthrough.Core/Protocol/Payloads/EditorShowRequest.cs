using CodeWalkthrough.Core.Selection;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>The params of <c>editor/show</c>: the file and its two lights.</summary>
public sealed class EditorShowRequest(string file, LineSpan? step, LineSpan? focus) {
  /// <summary>The file as a Windows path.</summary>
  public string File { get; } = file;

  public LineSpan? Step { get; } = step;

  public LineSpan? Focus { get; } = focus;

  /// <summary>The span scrolled into view: the sentence when there is one, else the step.</summary>
  public LineSpan? Target => Focus ?? Step;

  public static EditorShowRequest? From(JObject parameters) {
    var file = parameters.Value<string>(ParameterNames.FILE);
    if (string.IsNullOrEmpty(file)) {
      return null;
    }

    return new EditorShowRequest(
        PathFormat.ToWindows(file!),
        LineSpan.From(parameters[ParameterNames.STEP]),
        LineSpan.From(parameters[ParameterNames.FOCUS]));
  }
}
