import { useState } from 'react';
import { getSpeciesSpec, SPECIES_LIST, type SpeciesId } from '../domain/species';
import { renderQuadA4SheetCanvas } from '../scanner/canvasBridge';

interface SheetsModalProps {
  readonly onClose: () => void;
}

interface A4SheetGroup {
  readonly id: string;
  readonly title: string;
  readonly speciesIds: readonly SpeciesId[];
}

const A4_SHEET_GROUPS: readonly A4SheetGroup[] = [
  {
    id: 'page-1',
    title: '第 1 張 A4 · 經典海洋好友',
    speciesIds: ['dolphin', 'jellyfish', 'squid', 'turtle'],
  },
  {
    id: 'page-2',
    title: '第 2 張 A4 · 珊瑚礁大明星',
    speciesIds: ['crab', 'clownfish', 'whale', 'shark'],
  },
  {
    id: 'page-3',
    title: '第 3 張 A4 · 海底奇遇記',
    speciesIds: ['octopus', 'seahorse', 'manta', 'pufferfish'],
  },
  {
    id: 'page-4',
    title: '第 4 張 A4 · 童話夢幻海洋',
    speciesIds: ['angelfish', 'mermaid', 'narwhal', 'seadragon'],
  },
];

export function SheetsModal({ onClose }: SheetsModalProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [printDataUrls, setPrintDataUrls] = useState<readonly string[] | null>(null);

  const handleDownloadGroup = async (group: A4SheetGroup) => {
    setBusyKey(group.id);
    try {
      const canvas = await renderQuadA4SheetCanvas(group.speciesIds, group.title);
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `塗鴉水族箱-環保A4圖紙-${group.id}.png`;
      a.click();
    } finally {
      setBusyKey(null);
    }
  };

  const handlePrintGroups = async (groups: readonly A4SheetGroup[]) => {
    setBusyKey(groups.length > 1 ? 'all' : groups[0]!.id);
    try {
      const urls: string[] = [];
      for (const group of groups) {
        const canvas = await renderQuadA4SheetCanvas(group.speciesIds, group.title);
        urls.push(canvas.toDataURL('image/png'));
      }
      setPrintDataUrls(urls);
      // Wait for images to paint in print container before opening print dialog
      window.setTimeout(() => {
        window.print();
      }, 250);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <>
      <div className="modal-backdrop no-print" role="dialog" aria-modal="true" aria-label="下載專用圖紙">
        <div className="modal-card" style={{ maxWidth: 720 }}>
          <div className="modal-header">
            <h2>🖨️ 環保 4 合 1 專用圖紙（共 {SPECIES_LIST.length} 種）</h2>
            <button type="button" className="btn" onClick={onClose}>
              關閉
            </button>
          </div>

          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div
              style={{
                padding: 12,
                borderRadius: 12,
                background: 'rgba(16, 185, 129, 0.16)',
                border: '1px solid rgba(52, 211, 153, 0.3)',
                color: '#ecfdf5',
                fontSize: 13,
                lineHeight: 1.55,
              }}
            >
              🌿 <strong>環保省紙設計</strong>：每張 A4 一次印 <strong>4 隻動物</strong>，16 種海洋與童話生物只需 4 張 A4！每格皆有獨立四角「回」字定位框與條碼，畫完後靠近單格或沿虛線剪開即可掃描。
            </div>

            <button
              type="button"
              className="btn primary"
              disabled={busyKey !== null}
              onClick={() => void handlePrintGroups(A4_SHEET_GROUPS)}
            >
              {busyKey === 'all'
                ? '正在產生 4 張環保 A4 圖紙…'
                : '🌿 一次列印／匯出全部 4 張 A4 圖紙（共 16 種生物）'}
            </button>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
                gap: 12,
              }}
            >
              {A4_SHEET_GROUPS.map((group) => (
                <div
                  key={group.id}
                  style={{
                    borderRadius: 14,
                    background: 'rgba(6, 36, 61, 0.85)',
                    border: '1px solid rgba(186, 230, 253, 0.25)',
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <strong style={{ fontSize: 14, color: '#fef08a' }}>{group.title}</strong>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 8,
                      background: '#ffffff',
                      borderRadius: 10,
                      padding: 8,
                    }}
                  >
                    {group.speciesIds.map((id) => {
                      const sp = getSpeciesSpec(id);
                      return (
                        <div
                          key={id}
                          style={{
                            border: '1px dashed #cbd5e1',
                            borderRadius: 6,
                            padding: 4,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 2,
                          }}
                        >
                          <img
                            src={sp.outlineUrl}
                            alt={sp.name}
                            style={{ width: '100%', height: 64, objectFit: 'contain' }}
                          />
                          <span style={{ fontSize: 11, fontWeight: 700, color: '#0f172a' }}>
                            {sp.name}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', gap: 6, width: '100%' }}>
                    <button
                      type="button"
                      className="btn primary"
                      style={{ flex: 1, padding: '7px 10px', fontSize: 12 }}
                      disabled={busyKey !== null}
                      onClick={() => void handleDownloadGroup(group)}
                    >
                      {busyKey === group.id ? '處理中…' : '下載此張 A4'}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '7px 12px', fontSize: 12 }}
                      disabled={busyKey !== null}
                      onClick={() => void handlePrintGroups([group])}
                    >
                      列印
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {printDataUrls && (
        <div
          className="print-preview-root"
          style={{
            position: 'fixed',
            inset: 0,
            background: '#ffffff',
            zIndex: 100,
            overflow: 'auto',
          }}
        >
          <div
            className="no-print"
            style={{
              position: 'sticky',
              top: 0,
              padding: 12,
              background: '#082f49',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span>列印預覽（共 {printDataUrls.length} 張 A4，每張 4 隻生物）</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn primary" onClick={() => window.print()}>
                列印 / 存成 PDF
              </button>
              <button type="button" className="btn" onClick={() => setPrintDataUrls(null)}>
                返回
              </button>
            </div>
          </div>
          {printDataUrls.map((url, idx) => (
            <div
              key={idx}
              className="print-sheet-page"
              style={{
                pageBreakAfter: idx < printDataUrls.length - 1 ? 'always' : 'auto',
                display: 'flex',
                justifyContent: 'center',
                padding: '10px 0',
              }}
            >
              <img src={url} alt={`環保 A4 圖紙 ${idx + 1}`} style={{ maxWidth: '100%', height: 'auto' }} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
