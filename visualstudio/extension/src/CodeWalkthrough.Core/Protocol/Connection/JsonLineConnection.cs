using System;
using System.Collections.Concurrent;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;

namespace CodeWalkthrough.Core.Protocol;

/// <summary>
/// One JSON message per line in each direction, with request ids per sender (visualstudio/PROTOCOL.md, Transport).
/// </summary>
public sealed class JsonLineConnection {
  private const string CLOSED_MESSAGE = "The connection closed before the answer arrived";

  private readonly TextReader reader;
  private readonly TextWriter writer;
  private readonly IProtocolHandler handler;
  private readonly Action<string> log;
  private readonly SemaphoreSlim writeLock = new(1, 1);
  private readonly ConcurrentDictionary<long, TaskCompletionSource<JToken?>> pending = new();
  private long lastRequestId;

  public JsonLineConnection(TextReader reader, TextWriter writer, IProtocolHandler handler, Action<string> log) {
    this.reader = reader;
    this.writer = writer;
    this.handler = handler;
    this.log = log;
  }

  public Task NotifyAsync(string method, JObject parameters) =>
      WriteAsync(new JObject { [ProtocolFields.METHOD] = method, [ProtocolFields.PARAMS] = parameters });

  public async Task<JToken?> RequestAsync(string method, JObject parameters, CancellationToken cancellationToken) {
    var id = Interlocked.Increment(ref lastRequestId);
    var answer = new TaskCompletionSource<JToken?>(TaskCreationOptions.RunContinuationsAsynchronously);
    pending[id] = answer;
    using var registration = cancellationToken.Register(() => Abandon(id));
    try {
      await WriteAsync(new JObject {
        [ProtocolFields.ID] = id,
        [ProtocolFields.METHOD] = method,
        [ProtocolFields.PARAMS] = parameters
      }).ConfigureAwait(false);
    } catch (IOException) {
      Abandon(id);
      throw;
    }

    return await answer.Task.ConfigureAwait(false);
  }

  /// <summary>Reads until the other side closes its output, then fails every request still waiting.</summary>
  public async Task RunAsync() {
    while (true) {
      var line = await reader.ReadLineAsync().ConfigureAwait(false);
      if (line is null) {
        break;
      }

      await ReceiveLineAsync(line).ConfigureAwait(false);
    }

    FailPending();
  }

  public async Task ReceiveLineAsync(string line) {
    if (string.IsNullOrWhiteSpace(line)) {
      return;
    }

    if (!JsonLine.TryParse(line, out var token) || token is not JObject message) {
      log($"Ignored a line that is not a JSON object: {line}");
      return;
    }

    var method = message.Value<string>(ProtocolFields.METHOD);
    var id = message[ProtocolFields.ID];
    var isAnswer = method is null && id is not null;
    if (isAnswer) {
      CompleteRequest(message, id!);
      return;
    }

    if (method is null) {
      log($"Ignored a message without a method: {line}");
      return;
    }

    var parameters = message[ProtocolFields.PARAMS] as JObject ?? [];
    if (id is null) {
      await DispatchNotificationAsync(method, parameters).ConfigureAwait(false);
      return;
    }

    await DispatchRequestAsync(id, method, parameters).ConfigureAwait(false);
  }

  private async Task DispatchNotificationAsync(string method, JObject parameters) {
    try {
      await handler.HandleNotificationAsync(method, parameters).ConfigureAwait(false);
    } catch (Exception exception) {
      log($"{method} failed: {exception.Message}");
    }
  }

  private async Task DispatchRequestAsync(JToken id, string method, JObject parameters) {
    JObject answer;
    try {
      var result = await handler.HandleRequestAsync(method, parameters).ConfigureAwait(false);
      answer = new JObject { [ProtocolFields.ID] = id, [ProtocolFields.RESULT] = result ?? JValue.CreateNull() };
    } catch (Exception exception) {
      log($"{method} failed: {exception.Message}");
      answer = new JObject { [ProtocolFields.ID] = id, [ProtocolFields.ERROR] = exception.Message };
    }

    await WriteAsync(answer).ConfigureAwait(false);
  }

  private void CompleteRequest(JObject message, JToken id) {
    if (id.Type != JTokenType.Integer || !pending.TryRemove(id.Value<long>(), out var answer)) {
      log($"Ignored an answer to no pending request: {JsonLine.Print(message)}");
      return;
    }

    var error = message[ProtocolFields.ERROR];
    if (error is not null && error.Type != JTokenType.Null) {
      answer.TrySetException(new RemoteErrorException(error.ToString()));
      return;
    }

    answer.TrySetResult(message[ProtocolFields.RESULT]);
  }

  private void Abandon(long id) {
    if (pending.TryRemove(id, out var answer)) {
      answer.TrySetCanceled();
    }
  }

  private void FailPending() {
    foreach (var id in pending.Keys) {
      if (pending.TryRemove(id, out var answer)) {
        answer.TrySetException(new RemoteErrorException(CLOSED_MESSAGE));
      }
    }
  }

  private async Task WriteAsync(JObject message) {
    var line = JsonLine.Print(message);
    await writeLock.WaitAsync().ConfigureAwait(false);
    try {
      await writer.WriteAsync(line + "\n").ConfigureAwait(false);
      await writer.FlushAsync().ConfigureAwait(false);
    } finally {
      writeLock.Release();
    }
  }
}
