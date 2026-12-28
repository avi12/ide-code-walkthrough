using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>The params of <c>notify</c>.</summary>
public sealed class Notification(NotifyLevel level, string message) {
  private const string WARN_LEVEL = "warn";

  public NotifyLevel Level { get; } = level;

  public string Message { get; } = message;

  public static Notification From(JObject parameters) => new(
      parameters.Value<string>(ParameterNames.LEVEL) == WARN_LEVEL ? NotifyLevel.Warn : NotifyLevel.Info,
      parameters.Value<string>(ParameterNames.MESSAGE) ?? string.Empty);
}
