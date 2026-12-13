import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, BrutalCard, Btn, Modal } from "./primitives";
import { getFinaleFileUrl, getPresentationUrl, getReportUrl } from "@/lib/repositories/reportRepository";
import { errorMessage } from "@/lib/services/errors";

// A team's report PDF from the main site's bucket, in three shapes:
//
// - ReportPanel: the report next to the grading grid on a wide screen, so a
//   juror reads and grades at the same time;
// - ReportViewer: a button opening the report in a modal, for narrow screens
//   where there's no room for two columns;
// - ReportModal: just the modal, for a table of many reports — the page
//   keeps which one is open, so it holds a single modal.
//
// PresentationViewer is the ReportViewer of the presentation a team shows
// when it defends: the same button and modal, in rose. At the finale it also
// opens the synthesis the opponent fills.
//
// The signed link expires after ten minutes; an already-loaded PDF keeps
// showing, and both shapes can hand it over to a new tab (phone browsers
// often can't embed a PDF at all).
// `src` shows a given file instead (the guide's sample report and
// presentation).

const REPORT_URL_FRESH_MS = 8 * 60 * 1000;

function useReportUrl(reportId: string | null, src?: string, finale = false) {
  return useQuery({
    queryKey: ["report-url", reportId],
    queryFn: () => (finale ? getFinaleFileUrl("report", reportId!) : getReportUrl(reportId!)),
    enabled: !src && reportId !== null,
    staleTime: REPORT_URL_FRESH_MS,
    retry: false,
  });
}

const openInTab = (url: string | null) => url && window.open(url, "_blank", "noopener");

export function ReportPanel({ reportId, finale = false, src, title }: { reportId: string; finale?: boolean; src?: string; title: string }) {
  const query = useReportUrl(reportId, src, finale);
  const url = src ?? query.data?.url ?? null;

  return (
    <BrutalCard withCorners={false} className="flex flex-col overflow-hidden" style={{ height: "calc(100vh - 7rem)" }}>
      <div
        className="px-4 py-2 flex items-center justify-between gap-3 shrink-0"
        style={{ borderBottom: "1px solid var(--border)", background: "var(--paper-2)" }}
      >
        <span className="font-mont text-tiny uppercase tracking-widest truncate" style={{ color: "var(--forest)", fontWeight: 900 }}>
          {title}
        </span>
        <Btn variant="ghost" size="sm" disabled={!url} onClick={() => openInTab(url)}>
          Ouvrir dans un onglet
        </Btn>
      </div>
      {query.isError ? (
        <div className="p-4"><Alert>{errorMessage(query.error, "Rapport introuvable.")}</Alert></div>
      ) : url ? (
        <iframe src={url} title={title} className="flex-1 w-full" style={{ border: "none", background: "var(--paper-2)" }} />
      ) : (
        <div className="flex-1 grid place-items-center font-mont text-tiny uppercase tracking-widest" style={{ color: "var(--ink-faint)" }}>
          Ouverture du rapport...
        </div>
      )}
    </BrutalCard>
  );
}


// `report`: the one to show (its id and the modal's title), null when closed
export function ReportModal({ report, onClose }: { report: { id: string; title: string } | null; onClose: () => void }) {
  const query = useReportUrl(report?.id ?? null);
  const url = query.data?.url ?? null;
  return (
    <Modal
      open={report !== null}
      title={report?.title ?? ""}
      width="min(62rem, calc(100vw - 2rem))"
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>Fermer</Btn>
          <Btn disabled={!url} onClick={() => openInTab(url)}>Ouvrir dans un onglet</Btn>
        </>
      }
    >
      {query.isError ? (
        <Alert>{errorMessage(query.error, "Rapport introuvable.")}</Alert>
      ) : url ? (
        <iframe src={url} title={report?.title ?? "Rapport"} className="pdf-frame" />
      ) : (
        <div className="pdf-frame grid place-items-center font-mont text-tiny uppercase tracking-widest" style={{ color: "var(--ink-faint)" }}>
          Ouverture du rapport...
        </div>
      )}
    </Modal>
  );
}

export function ReportViewer({
  reportId,
  finale = false,
  src,
  title,
  label = "Voir le rapport (PDF)",
}: {
  reportId: string;
  finale?: boolean; // a finale report (part B)
  src?: string;
  title: string;
  label?: string; // the button's text (short in tables)
}) {
  return (
    <PdfButton
      load={async () => src ?? (await (finale ? getFinaleFileUrl("report", reportId) : getReportUrl(reportId))).url}
      title={title}
      label={label}
      variant="forest"
      notFound="Rapport introuvable."
    />
  );
}

export function PresentationViewer({ presentationId, kind = "qualifs", src, title, label }: {
  presentationId: string;
  kind?: "qualifs" | "finale" | "synthesis"; // a presentation of the qualifiers or of the finale, or a synthesis
  src?: string;
  title: string;
  label?: string; // the button's text (short in tables)
}) {
  const synthesis = kind === "synthesis";
  return (
    <PdfButton
      load={async () => src ?? (await (kind === "qualifs" ? getPresentationUrl(presentationId) : getFinaleFileUrl(kind, presentationId))).url}
      title={title}
      label={label ?? (synthesis ? "Voir la synthèse (PDF)" : "Voir la présentation (PDF)")}
      variant="rose"
      notFound={synthesis ? "Synthèse introuvable." : "Présentation introuvable."}
    />
  );
}

// A button opening one of the bucket's PDFs in a modal. `load` gets its link
// when the button is pressed, so the link is a fresh one every time.
function PdfButton({
  load,
  title,
  label,
  variant,
  notFound,
}: {
  load: () => Promise<string>;
  title: string;
  label: string;
  variant: "forest" | "rose";
  notFound: string; // said when the link can't be had
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = async () => {
    setBusy(true);
    setError(null);
    try {
      setUrl(await load());
    } catch (err) {
      setError(errorMessage(err, notFound));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Btn variant={variant} size="sm" onClick={open} disabled={busy}>
        {busy ? "Ouverture..." : label}
      </Btn>
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}
      <Modal
        open={url !== null}
        title={title}
        width="min(62rem, calc(100vw - 2rem))"
        onClose={() => setUrl(null)}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setUrl(null)}>Fermer</Btn>
            <Btn onClick={() => openInTab(url)}>Ouvrir dans un onglet</Btn>
          </>
        }
      >
        {url && (
          <iframe src={url} title={title} className="pdf-frame" />
        )}
      </Modal>
    </>
  );
}
