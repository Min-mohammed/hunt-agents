// kql RUN.json : runs queries on an in-memory Kusto engine and checks them with Microsoft's parser
// This engine reads has, has_any and has_all as "contains". Microsoft's engine matches whole terms only: 'SecretGet' has 'Get' is true here and false there.
// So a pass here proves nothing about those filters. The cases in tests/hunts/ run on Microsoft's own engine: use them for every query that has such a filter.
// RUN.json: { "schemas": { "Table": "Col:type, Col:type" }, "rows": { "Table": [ { "Col": value } ] }, "queries": { "id": "text" } }
using System.Text.Json; using System.Text.Json.Nodes; using System.Globalization;
using Kusto.Language; using Kusto.Language.Symbols; using KustoLoco.Core;
var run = JsonNode.Parse(File.ReadAllText(args[0]))!;
TypeSymbol sym(string t) => t switch { "string" => ScalarTypes.String, "int" => ScalarTypes.Int, "long" => ScalarTypes.Long, "real" => ScalarTypes.Real, "datetime" => ScalarTypes.DateTime, "bool" or "boolean" => ScalarTypes.Bool, "dynamic" => ScalarTypes.Dynamic, "guid" => ScalarTypes.Guid, _ => throw new Exception("type " + t) };
Type net(string t) => t switch { "string" => typeof(string), "int" => typeof(long), "long" => typeof(long), "real" => typeof(double), "datetime" => typeof(DateTime), "bool" or "boolean" => typeof(bool), "dynamic" => typeof(JsonNode), "guid" => typeof(Guid), _ => throw new Exception("type " + t) };
object? val(JsonNode? v, string t) {
    if (v is null) return t == "string" ? "" : null;
    if (t == "dynamic") return JsonNode.Parse(v.ToJsonString());
    var s = v is JsonValue jv && jv.TryGetValue<string>(out var str) ? str : v.ToJsonString();
    return t switch { "string" => s, "int" => long.Parse(s, CultureInfo.InvariantCulture), "long" => long.Parse(s, CultureInfo.InvariantCulture), "real" => double.Parse(s, CultureInfo.InvariantCulture),
        "datetime" => DateTime.Parse(s, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal), "bool" or "boolean" => bool.Parse(s), "guid" => Guid.Parse(s), _ => throw new Exception(t) };
}
var ctx = new KustoQueryContext(); var symbols = new List<Symbol>(); var problems = new JsonArray();
foreach (var (name, spec) in run["schemas"]!.AsObject()) {
    var cols = spec!.GetValue<string>().Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(c => c.Split(':')).Select(c => (n: c[0].Trim(), t: c[1].Trim())).ToArray();
    symbols.Add(new TableSymbol(name, cols.Select(c => new ColumnSymbol(c.n, sym(c.t)))));
    var rows = run["rows"]![name]?.AsArray() ?? new JsonArray();
    foreach (var r in rows) foreach (var k in r!.AsObject()) if (!cols.Any(c => c.n == k.Key)) problems.Add($"planted row uses a column that {name} doesn't have: {k.Key}");
    var b = TableBuilder.CreateEmpty(name, rows.Count);
    foreach (var (n, t) in cols) b = b.WithColumn(n, net(t), rows.Select(r => val(r![n], t)).ToArray()!);
    ctx.AddTable(b);
}
var globals = GlobalState.Default.WithDatabase(new DatabaseSymbol("db", symbols));
var res = new JsonObject();
foreach (var (id, q) in run["queries"]!.AsObject()) {
    var text = q!.GetValue<string>(); var o = new JsonObject();
    var code = KustoCode.ParseAndAnalyze(text, globals);
    o["parser"] = new JsonArray(code.GetDiagnostics().Select(d => (JsonNode)$"{d.Severity} {d.Code}: {d.Message} @ {text.Substring(Math.Max(0, d.Start - 0), Math.Min(60, text.Length - d.Start)).Replace("\n", " ")}").ToArray());
    if (id.EndsWith("#raw")) { res[id] = o; continue; }
    try { var r = await ctx.RunQuery(text); if (!string.IsNullOrEmpty(r.Error)) o["error"] = r.Error; else o["rows"] = JsonNode.Parse(JsonSerializer.Serialize(r.AsOrderedDictionarySet(10000), new JsonSerializerOptions { WriteIndented = false })); }
    catch (Exception e) { o["error"] = e.GetType().Name + ": " + e.Message; }
    res[id] = o;
}
Console.WriteLine(new JsonObject { ["problems"] = problems, ["results"] = res }.ToJsonString(new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));
