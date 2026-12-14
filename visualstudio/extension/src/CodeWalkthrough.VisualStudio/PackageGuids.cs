using System;

namespace CodeWalkthrough.VisualStudio;

/// <summary>The package's guids; the package and command set guids are mirrored by CodeWalkthrough.vsct.</summary>
internal static class PackageGuids
{
    public const string PackageString = "4f1d2a6e-8c3b-4e5a-9a71-2d6c0b8e3f10";
    public const string CommandSetString = "9b7c4e21-5a3d-4f6e-8b12-7e0d3c9a6f24";
    public const string ChatToolWindowString = "2c8e5f37-1b4a-4d6c-9e83-5a7f0d2b4c61";
    public const string StepToolWindowString = "7d3a9c15-6e2b-4f8d-a14c-3b5e8f0a2d72";
    public const string OutputPaneString = "e15b7a43-9c2d-4b6e-8f31-0a4d6c2e8b93";

    public static readonly Guid CommandSet = new(CommandSetString);
    public static readonly Guid OutputPane = new(OutputPaneString);
}
