using CodeWalkthrough.Core.Protocol;
using Newtonsoft.Json.Linq;
using Xunit;

namespace CodeWalkthrough.Core.Tests;

public sealed class JsonLineConnectionTests {
  private const string ECHO_METHOD = "echo";

  private sealed class RecordingHandler : IProtocolHandler {
    public List<(string Method, JObject Parameters)> Notifications { get; } = [];

    /// <summary>The answer to <c>offer</c>, once the user gives it.</summary>
    public TaskCompletionSource<JToken?> Offer { get; } = new();

    public Task HandleNotificationAsync(string method, JObject parameters) {
      Notifications.Add((method, parameters));
      return Task.CompletedTask;
    }

    public Task<JToken?> HandleRequestAsync(string method, JObject parameters) => method switch {
      ECHO_METHOD => Task.FromResult<JToken?>(parameters),
      MethodNames.OFFER => Offer.Task,
      _ => throw new UnknownMethodException(method)
    };
  }

  private static (JsonLineConnection Connection, StringWriter Output, RecordingHandler Handler, List<string> Log) Create(
      string input = "") {
    var output = new StringWriter();
    var handler = new RecordingHandler();
    var log = new List<string>();
    var connection = new JsonLineConnection(new StringReader(input), output, handler, log.Add);
    return (connection, output, handler, log);
  }

  private static JObject[] Lines(StringWriter output) =>
      [.. output.ToString().Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(JObject.Parse)];

  [Fact]
  public async Task NotificationIsOneLineWithoutId() {
    var (connection, output, _, _) = Create();
    await connection.NotifyAsync(MethodNames.START, ExtensionMessages.Start("C:/src", "0.1.0", "en-US"));
    Assert.EndsWith("\n", output.ToString());
    var line = Assert.Single(Lines(output));
    Assert.Null(line[ProtocolFields.ID]);
    Assert.Equal(MethodNames.START, line.Value<string>(ProtocolFields.METHOD));
    Assert.Equal("C:/src", line[ProtocolFields.PARAMS]![ParameterNames.ROOT]!.Value<string>());
  }

  [Fact]
  public async Task RequestIdsIncreaseAndAnswersResolve() {
    var (connection, output, _, _) = Create();
    var first = connection.RequestAsync(MethodNames.VOICES, ExtensionMessages.Empty(), CancellationToken.None);
    var second = connection.RequestAsync(MethodNames.API_PROVIDERS, ExtensionMessages.Empty(), CancellationToken.None);
    var ids = Lines(output).Select(line => line.Value<long>(ProtocolFields.ID)).ToArray();
    Assert.Equal([1L, 2L], ids);

    await connection.ReceiveLineAsync("""{"id":2,"result":["b"]}""");
    await connection.ReceiveLineAsync("""{"id":1,"result":"a"}""");
    Assert.Equal("a", (await first)!.Value<string>());
    Assert.Equal("b", (await second)![0]!.Value<string>());
  }

  [Fact]
  public async Task ErrorAnswerFailsTheRequest() {
    var (connection, _, _, _) = Create();
    var request = connection.RequestAsync(MethodNames.VOICES, ExtensionMessages.Empty(), CancellationToken.None);
    await connection.ReceiveLineAsync("""{"id":1,"error":"no voices"}""");
    var error = await Assert.ThrowsAsync<RemoteErrorException>(() => request);
    Assert.Equal("no voices", error.Message);
  }

  [Fact]
  public async Task IncomingRequestIsAnsweredWithTheSameId() {
    var (connection, output, _, _) = Create();
    await connection.ReceiveLineAsync("""{"id":7,"method":"echo","params":{"value":"x"}}""");
    var answer = Assert.Single(Lines(output));
    Assert.Equal(7, answer.Value<int>(ProtocolFields.ID));
    Assert.Equal("x", answer[ProtocolFields.RESULT]![ParameterNames.VALUE]!.Value<string>());
  }

  [Fact]
  public async Task LinesAfterARequestThatWaitsForTheUserAreStillRead() {
    var (connection, output, handler, _) = Create();
    await connection.ReceiveLineAsync("""{"id":1,"method":"offer","params":{}}""");
    await connection.ReceiveLineAsync("""{"method":"editor/clear","params":{}}""");
    Assert.Single(handler.Notifications);
    Assert.Empty(output.ToString());
    handler.Offer.SetResult(true);
    Assert.True(SpinWait.SpinUntil(() => Lines(output).Any(), TimeSpan.FromSeconds(5)));
    Assert.True(Assert.Single(Lines(output)).Value<bool>(ProtocolFields.RESULT));
  }

  [Fact]
  public async Task UnknownRequestIsAnsweredWithAnError() {
    var (connection, output, _, log) = Create();
    await connection.ReceiveLineAsync("""{"id":3,"method":"nope","params":{}}""");
    var answer = Assert.Single(Lines(output));
    Assert.Equal(3, answer.Value<int>(ProtocolFields.ID));
    Assert.Contains("nope", answer.Value<string>(ProtocolFields.ERROR));
    Assert.Single(log);
  }

  [Fact]
  public async Task InvalidLineIsLoggedAndIgnored() {
    var (connection, output, handler, log) = Create();
    await connection.ReceiveLineAsync("{not json");
    Assert.Empty(output.ToString());
    Assert.Empty(handler.Notifications);
    Assert.Single(log);
  }

  [Fact]
  public async Task DateLikeStringsStayStrings() {
    var (connection, _, handler, _) = Create();
    await connection.ReceiveLineAsync("""{"method":"page/post","params":{"value":"2024-01-01T00:00:00Z"}}""");
    var (_, parameters) = Assert.Single(handler.Notifications);
    Assert.Equal(JTokenType.String, parameters[ParameterNames.VALUE]!.Type);
    Assert.Equal("2024-01-01T00:00:00Z", parameters.Value<string>(ParameterNames.VALUE));
  }

  [Fact]
  public async Task ClosingFailsPendingRequests() {
    var (connection, _, _, _) = Create();
    var request = connection.RequestAsync(MethodNames.VOICES, ExtensionMessages.Empty(), CancellationToken.None);
    await connection.RunAsync();
    await Assert.ThrowsAsync<RemoteErrorException>(() => request);
  }

  [Fact]
  public async Task RunAsyncDispatchesEveryLine() {
    var (connection, _, handler, _) = Create("""
            {"method":"context","params":{"canNext":true}}
            {"method":"editor/clear","params":{}}
            """);
    await connection.RunAsync();
    Assert.Equal([MethodNames.CONTEXT, MethodNames.EDITOR_CLEAR], handler.Notifications.Select(item => item.Method));
  }
}
