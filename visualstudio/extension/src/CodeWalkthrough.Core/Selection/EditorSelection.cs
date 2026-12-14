namespace CodeWalkthrough.Core.Selection;

/// <summary>What the editor reports about its selection, before it becomes an <see cref="AskSelection"/>.</summary>
public sealed class EditorSelection {
  public EditorSelection(string? filePath, int startPosition, int endPosition, int startLine, int endLine, int endColumn) {
    FilePath = filePath;
    StartPosition = startPosition;
    EndPosition = endPosition;
    StartLine = startLine;
    EndLine = endLine;
    EndColumn = endColumn;
  }

  public string? FilePath {
    get;
  }

  public int StartPosition {
    get;
  }

  public int EndPosition {
    get;
  }

  public int StartLine {
    get;
  }

  public int EndLine {
    get;
  }

  public int EndColumn {
    get;
  }
}
