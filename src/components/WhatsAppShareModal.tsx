import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Share2,
  X,
} from 'lucide-react';
import type { Lang } from '../types/portal';

export interface ShareCardStat {
  labelTe: string;
  labelEn: string;
  value: string;
}

export interface ShareCardData {
  kind: 'notice' | 'funds' | 'meeting';
  badgeTe: string;
  badgeEn: string;
  titleTe: string;
  titleEn: string;
  bodyTe: string;
  bodyEn: string;
  stats?: ShareCardStat[];
  metaLineTe?: string;
  metaLineEn?: string;
  filename: string;
}

interface WhatsAppShareModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  card: ShareCardData | null;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines - 1) {
        let truncated = word;
        while (truncated.length > 3 && ctx.measureText(`${truncated}…`).width > maxWidth) {
          truncated = truncated.slice(0, -1);
        }
        lines.push(`${truncated}…`);
        return lines;
      }
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function renderShareCardCanvas(
  canvas: HTMLCanvasElement,
  card: ShareCardData,
  lang: Lang
): void {
  const isTe = lang === 'te';
  const W = 1080;
  const H = 1080;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background paper
  ctx.fillStyle = '#FAF9F3';
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative border
  ctx.strokeStyle = '#DFE3D5';
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 28, 28, W - 56, H - 56, 36);
  ctx.stroke();

  // Top Header Band
  const headerColor =
    card.kind === 'notice' ? '#A62B22' : card.kind === 'meeting' ? '#223B38' : '#1B6B3A';
  ctx.fillStyle = headerColor;
  drawRoundedRect(ctx, 56, 56, W - 112, 200, 28);
  ctx.fill();

  // Saffron accent rule
  ctx.fillStyle = '#D97724';
  ctx.fillRect(56, 240, W - 112, 14);

  // Header Badge
  ctx.fillStyle = '#F4C44E';
  ctx.font = '700 28px "Noto Sans Telugu", "Noto Sans", sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(isTe ? card.badgeTe : card.badgeEn, 96, 96);

  // Village Title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 44px "Noto Sans Telugu", "Noto Sans", sans-serif';
  ctx.fillText(
    isTe ? 'కొకనారాయణపాలెం గ్రామ పంచాయతీ' : 'Kokanarayanapalem Gram Panchayat',
    96,
    144
  );

  // Main Card Title
  let y = 310;
  ctx.fillStyle = '#162E21';
  ctx.font = '800 44px "Noto Sans Telugu", "Noto Sans", sans-serif';
  const titleLines = wrapCanvasText(ctx, isTe ? card.titleTe : card.titleEn, W - 160, 2);
  for (const line of titleLines) {
    ctx.fillText(line, 80, y);
    y += 60;
  }

  // Optional Meta line (date / venue / period)
  const metaText = isTe ? card.metaLineTe || card.metaLineEn : card.metaLineEn || card.metaLineTe;
  if (metaText) {
    y += 8;
    ctx.fillStyle = '#455B50';
    ctx.font = '600 28px "Noto Sans Telugu", "Noto Sans", sans-serif';
    const metaLines = wrapCanvasText(ctx, metaText, W - 160, 2);
    for (const line of metaLines) {
      ctx.fillText(line, 80, y);
      y += 40;
    }
  }

  // Optional Stats Grid
  if (card.stats && card.stats.length > 0) {
    y += 28;
    const cols = 2;
    const gap = 24;
    const boxW = (W - 160 - gap) / cols;
    const boxH = 128;
    card.stats.slice(0, 4).forEach((st, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const bx = 80 + col * (boxW + gap);
      const by = y + row * (boxH + gap);

      ctx.fillStyle = '#FFFFFF';
      drawRoundedRect(ctx, bx, by, boxW, boxH, 20);
      ctx.fill();
      ctx.strokeStyle = '#CFE0C7';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#455B50';
      ctx.font = '600 24px "Noto Sans Telugu", "Noto Sans", sans-serif';
      ctx.fillText(isTe ? st.labelTe : st.labelEn, bx + 26, by + 24);

      ctx.fillStyle = '#1B6B3A';
      ctx.font = '800 38px "Noto Sans", sans-serif';
      ctx.fillText(st.value, bx + 26, by + 64);
    });
    const rows = Math.ceil(Math.min(4, card.stats.length) / cols);
    y += rows * (boxH + gap) + 8;
  }

  // Body Text Box
  y += 24;
  const bodyBoxH = Math.max(180, 910 - y);
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, 80, y, W - 160, bodyBoxH, 24);
  ctx.fill();
  ctx.strokeStyle = '#DFE3D5';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#162E21';
  ctx.font = '500 30px "Noto Sans Telugu", "Noto Sans", sans-serif';
  const bodyText = isTe ? card.bodyTe : card.bodyEn;
  const maxLines = Math.max(3, Math.floor((bodyBoxH - 60) / 48));
  const bodyLines = wrapCanvasText(ctx, bodyText, W - 224, maxLines);
  let by = y + 36;
  for (const line of bodyLines) {
    ctx.fillText(line, 112, by);
    by += 48;
  }

  // Footer
  ctx.fillStyle = '#455B50';
  ctx.font = '600 24px "Noto Sans Telugu", "Noto Sans", sans-serif';
  const dateStr = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  ctx.fillText(
    isTe
      ? `అధికారిక గ్రామ పారదర్శకత పోర్టల్ · ${dateStr}`
      : `Official Village Transparency Portal · ${dateStr}`,
    80,
    955
  );
  ctx.fillStyle = '#1B6B3A';
  ctx.font = '700 24px "Noto Sans Telugu", "Noto Sans", sans-serif';
  ctx.fillText(isTe ? 'ప్రజలతో షేర్ చేయండి' : 'Share with Village', W - 320, 955);
}

export function WhatsAppShareModal({
  open,
  onClose,
  lang,
  card,
  onToast,
}: WhatsAppShareModalProps) {
  const isTe = lang === 'te';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [shareLang, setShareLang] = useState<Lang>(lang);

  useEffect(() => {
    setShareLang(lang);
  }, [lang, open]);

  useEffect(() => {
    if (!open || !card || !canvasRef.current) return;
    let active = true;
    const render = () => {
      if (!active || !canvasRef.current) return;
      renderShareCardCanvas(canvasRef.current, card, shareLang);
      try {
        setPreviewUrl(canvasRef.current.toDataURL('image/png'));
      } catch {
        setPreviewUrl('');
      }
    };
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(render).catch(render);
    } else {
      render();
    }
    return () => {
      active = false;
    };
  }, [open, card, shareLang]);

  const shareText = useMemo(() => {
    if (!card) return '';
    const isCardTe = shareLang === 'te';
    const lines = [
      isCardTe
        ? `*కొకనారాయణపాలెం గ్రామ పంచాయతీ*`
        : `*Kokanarayanapalem Gram Panchayat*`,
      isCardTe ? `*${card.titleTe}*` : `*${card.titleEn}*`,
    ];
    const meta = isCardTe ? card.metaLineTe || card.metaLineEn : card.metaLineEn || card.metaLineTe;
    if (meta) lines.push(meta);
    if (card.stats && card.stats.length > 0) {
      lines.push('');
      for (const st of card.stats) {
        lines.push(`• ${isCardTe ? st.labelTe : st.labelEn}: ${st.value}`);
      }
    }
    lines.push('');
    lines.push(isCardTe ? card.bodyTe : card.bodyEn);
    return lines.join('\n');
  }, [card, shareLang]);

  if (!open || !card) return null;

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      onToast(isTe ? 'సందేశం కాపీ చేయబడింది!' : 'Message copied to clipboard!', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast(isTe ? 'కాపీ చేయడం కుదరలేదు.' : 'Could not copy message.', 'error');
    }
  };

  const handleDownloadPng = () => {
    if (!canvasRef.current) return;
    try {
      const url = canvasRef.current.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${card.filename}_${shareLang}.png`;
      a.click();
      onToast(isTe ? 'WhatsApp కార్డ్ PNG డౌన్‌లోడ్ అయింది!' : 'Share card PNG downloaded!', 'success');
    } catch {
      onToast(isTe ? 'చిత్రం డౌన్‌లోడ్ విఫలమైంది.' : 'Unable to export card image.', 'error');
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator === 'undefined' || !navigator.share) {
      await handleCopy();
      return;
    }
    try {
      if (canvasRef.current) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvasRef.current?.toBlob((b) => resolve(b), 'image/png')
        );
        if (blob && typeof File !== 'undefined') {
          const file = new File([blob], `${card.filename}_${shareLang}.png`, { type: 'image/png' });
          if (navigator.canShare?.({ files: [file] })) {
            await navigator.share({
              title: shareLang === 'te' ? card.titleTe : card.titleEn,
              text: shareText,
              files: [file],
            });
            return;
          }
        }
      }
      await navigator.share({
        title: shareLang === 'te' ? card.titleTe : card.titleEn,
        text: shareText,
      });
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-[70] bg-[#102017]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-3xl border border-[#DFE3D5] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#1B6B3A] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Share2 className="w-5 h-5 text-[#F4C44E]" />
            <h3 className="font-bold text-sm sm:text-base">
              {isTe ? 'WhatsApp షేర్ కార్డ్' : 'WhatsApp Share Card'}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg overflow-hidden border border-white/25 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setShareLang('te')}
                className={`px-2.5 py-1 cursor-pointer ${
                  shareLang === 'te' ? 'bg-white text-[#1B6B3A]' : 'text-white/90 hover:bg-white/10'
                }`}
              >
                తెలుగు
              </button>
              <button
                type="button"
                onClick={() => setShareLang('en')}
                className={`px-2.5 py-1 cursor-pointer ${
                  shareLang === 'en' ? 'bg-white text-[#1B6B3A]' : 'text-white/90 hover:bg-white/10'
                }`}
              >
                English
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close share dialog"
              className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-12 gap-4">
          {/* Card Preview */}
          <div className="sm:col-span-6 space-y-2">
            <div className="text-[11px] font-bold text-[#455B50] flex items-center gap-1">
              <ImageIcon className="w-3.5 h-3.5 text-[#1B6B3A]" />
              <span>{isTe ? 'చిత్రం ప్రివ్యూ (1080×1080)' : 'Card Image Preview (1080×1080)'}</span>
            </div>
            <div className="rounded-2xl border border-[#DFE3D5] overflow-hidden bg-[#FAF9F3] aspect-square flex items-center justify-center">
              <canvas ref={canvasRef} className="hidden" />
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={shareLang === 'te' ? card.titleTe : card.titleEn}
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="text-xs text-[#667B70]">Generating preview…</span>
              )}
            </div>
          </div>

          {/* Message & Share Actions */}
          <div className="sm:col-span-6 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-[#455B50]">
                {isTe ? 'WhatsApp సందేశం' : 'WhatsApp Message Text'}
              </div>
              <pre className="p-3 rounded-xl bg-[#FAF9F3] border border-[#DFE3D5] text-xs text-[#162E21] whitespace-pre-wrap font-sans leading-relaxed max-h-56 overflow-y-auto">
                {shareText}
              </pre>
            </div>

            <div className="space-y-2">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#25D366] hover:bg-[#1FB658] text-[#0B3B1E] font-extrabold text-sm shadow-xs transition"
              >
                <ExternalLink className="w-4 h-4" />
                <span>{isTe ? 'WhatsApp లో పంపండి' : 'Send on WhatsApp'}</span>
              </a>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isTe ? 'PNG సేవ్' : 'Save PNG'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-[#DFE3D5] bg-white hover:bg-[#FAF9F3] text-[#162E21] text-xs font-bold cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#1B6B3A]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? (isTe ? 'కాపీ అయింది' : 'Copied') : isTe ? 'కాపీ' : 'Copy Text'}</span>
                </button>
              </div>

              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#CFE0C7] bg-[#EFF5EA] hover:bg-[#DCEBD7] text-[#1B6B3A] text-xs font-bold cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{isTe ? 'ఫోన్ షేర్ మెనూ (చిత్రంతో)' : 'Share Image via Phone'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
