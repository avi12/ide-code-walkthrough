using System;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>The protocol's <c>Span</c>: 0-based lines, <c>endLine</c> inclusive.</summary>
public sealed record LineSpan(int StartLine, int EndLine) {
  public int EndLine { get; } = Math.Max(StartLine, EndLine);

  public bool Contains(int line) => line >= StartLine && line <= EndLine;
}
