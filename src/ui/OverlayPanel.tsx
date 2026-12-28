import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { useI18n } from '../i18n'

interface Props {
  title: ReactNode
  onClose: () => void
  children: ReactNode
  width?: number
}

// Kaardi peale avanev paneel (Cities/R&D) – EI ole modaalne taustaga:
// kaart jääb vasakul nähtavaks ja kasutatavaks (map-first).
export function OverlayPanel({ title, onClose, children, width = 720 }: Props) {
  const { t } = useI18n()
  return (
    <div
      data-modal
      style={{
        position: 'fixed',
        top: 110,
        right: 20,
        bottom: 20,
        width: `min(${width}px, 92vw)`,
        zIndex: 55,
        display: 'flex',
        flexDirection: 'column',
        filter: 'drop-shadow(0 8px 24px rgba(0,0,0,0.5))',
      }}
    >
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, padding: 12 }}>
        <div className="panel-header" style={{ flexShrink: 0 }}>
          {title}
          <button
            data-focusable
            onClick={onClose}
            style={{ marginLeft: 'auto', padding: '2px 8px' }}
            title={t('sidebar.close')}
          >
            <X size={14} /> {t('sidebar.close')}
          </button>
        </div>
        <div style={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>{children}</div>
      </div>
    </div>
  )
}
