using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>The protocol's <c>Span</c>: 0-based lines, <c>endLine</c> inclusive.</summary>
public sealed class LineSpan {
  public LineSpan(int startLine, int endLine) {
    StartLine = startLine;
    EndLine = endLine < startLine ? startLine : endLine;
  }

  public int StartLine {
    get;
  }

  public int EndLine {
    get;
  }

  public bool Contains(int line) => line >= StartLine && line <= EndLine;

  /// <summary>Null for a missing or null span, as <c>editor/show</c> sends it.</summary>
  public static LineSpan? From(JToken? token) {
    if (token is not JObject span) {
      return null;
    }

    return new LineSpan(span.Value<int>(ParameterNames.START_LINE), span.Value<int>(ParameterNames.END_LINE));
  }
}
