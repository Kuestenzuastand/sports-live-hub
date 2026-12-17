import { useEffect, useState } from "react";
import type { SkiNewsItem } from "../../../shared/ski-jumping";
import { IconRefresh } from "../../components/Icons";
import { getSkiJumpingNews } from "../../lib/api";

function formatPublishedDe(iso: string | null): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.floor((Date.now() - ts) / 60_000);
  if (diffMin < 60 && diffMin >= 0) return `vor ${Math.max(1, diffMin)} Min.`;
  if (diffMin < 24 * 60 && diffMin >= 0) return `vor ${Math.floor(diffMin / 60)} Std.`;
  return new Date(ts).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function SkiNewsPanel() {
  const [items, setItems] = useState<SkiNewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    getSkiJumpingNews()
      .then((res) => setItems(res.items))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">Skisprung-News &amp; Rennberichte</h3>
          <div className="muted-text" style={{ fontSize: "0.74rem", marginTop: "2px" }}>
            Aktuelle Meldungen, Vorschauen &amp; Jury-Berichte (Berkutschi &amp; skispringen.com)
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={load} disabled={loading} aria-label="News aktualisieren">
          <IconRefresh size={15} />
        </button>
      </div>

      {error && <div className="err-banner">News konnten nicht geladen werden: {error}</div>}

      {loading && items.length === 0 ? (
        <div className="muted-text">Lade aktuelle Skisprung-News…</div>
      ) : (
        <div className="lb-list">
          {items.map((item) => (
            <a
              key={item.id}
              href={item.link}
              target="_blank"
              rel="noreferrer"
              className="lb-item"
              style={{ display: "block", padding: "0.75rem 0.85rem", textDecoration: "none", color: "inherit" }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem", marginBottom: "0.28rem" }}>
                <span className={`pill ${item.source === "Berkutschi" ? "blue" : "muted"}`} style={{ fontSize: "0.62rem" }}>
                  {item.source}
                </span>
                <span className="num muted-text" style={{ fontSize: "0.7rem" }}>
                  {formatPublishedDe(item.publishedAt)}
                </span>
              </div>
              <div style={{ fontWeight: 700, fontSize: "0.9rem", lineHeight: 1.32, marginBottom: "0.25rem" }}>
                {item.title}
              </div>
              {item.summary && (
                <div className="muted-text" style={{ fontSize: "0.77rem", lineHeight: 1.45 }}>
                  {item.summary}
                </div>
              )}
            </a>
          ))}
          {items.length === 0 && !loading && (
            <div className="muted-text center" style={{ padding: "1.4rem" }}>
              Aktuell keine News verfügbar.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
