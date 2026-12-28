using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>The params of <c>context</c>: what the Next, Previous and Toggle Editor Highlight commands show.</summary>
public sealed class WalkthroughContext(bool canNext, bool canPrevious, bool isEditorShown) {
  public static WalkthroughContext Initial { get; } = new(false, false, false);

  public bool CanNext { get; } = canNext;

  public bool CanPrevious { get; } = canPrevious;

  public bool IsEditorShown { get; } = isEditorShown;

  public static WalkthroughContext From(JObject parameters) => new(
      parameters.Value<bool?>(ParameterNames.CAN_NEXT) ?? false,
      parameters.Value<bool?>(ParameterNames.CAN_PREVIOUS) ?? false,
      parameters.Value<bool?>(ParameterNames.IS_EDITOR_SHOWN) ?? false);
}
