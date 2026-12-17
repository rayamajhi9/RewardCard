import QRCode from "qrcode";
import type { T } from "@/lib/i18n";
import NewCodeButton from "./new-code-button";
import { formatCardCode } from "@/lib/card-code";


// The member's code for this shop, as a QR code and as text, for staff to scan or type.
export async function CardCode({ code, slug, t }: { code: string; slug: string; t: T }) {
  const svg = await QRCode.toString(code, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
  return (
    <section aria-labelledby="code-h" className="panel flex items-center gap-4 p-4">
      <div
        role="img"
        aria-label={t("card.codeQr")}
        className="size-28 shrink-0 rounded-md bg-white p-2 text-black [&_svg]:size-full"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id="code-h" className="font-semibold">
          {t("card.codeTitle")}
        </h2>
        <p className="figure text-2xl tracking-wider" translate="no">
          {formatCardCode(code)}
        </p>
        <p className="text-xs text-subtle">{t("card.codeHelp")}</p>
        <NewCodeButton slug={slug} />
      </div>
    </section>
  );
}
