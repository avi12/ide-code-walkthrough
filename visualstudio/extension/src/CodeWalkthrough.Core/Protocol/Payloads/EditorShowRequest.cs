using CodeWalkthrough.Core.Selection;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>The params of <c>editor/show</c>: the file and its two lights.</summary>
public sealed record EditorShowRequest(string File, LineSpan? Step, LineSpan? Focus) {
  /// <summary>The file as a Windows path.</summary>
  public string File { get; } = PathFormat.ToWindows(File);

  /// <summary>The span scrolled into view: the sentence when there is one, else the step.</summary>
  public LineSpan? Target => Focus ?? Step;

  /// <summary>Null when the params name no file.</summary>
  public static EditorShowRequest? From(JObject parameters) =>
      string.IsNullOrEmpty(parameters.Value<string>(ParameterNames.FILE)) ? null : JsonLine.Read<EditorShowRequest>(parameters);
}
