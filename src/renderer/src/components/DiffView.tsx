import type { JSX } from 'react'
import type { FileDiff } from '@shared/types'
import { FilePlus2, FileText } from 'lucide-react'
import { basename } from '@/lib/utils'

interface DiffViewProps {
  diff: FileDiff
  compact?: boolean
}

interface NumberedLine {
  type: 'add' | 'del' | 'ctx' | 'meta'
  text: string
  oldNumber: number | null
  newNumber: number | null
}

function numberLines(diff: FileDiff): NumberedLine[][] {
  return diff.hunks.map((hunk) => {
    const match = /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(hunk.header)
    let oldLine = match ? Number(match[1]) : 0
    let newLine = match ? Number(match[2]) : 0
    return hunk.lines.map((line) => {
      if (line.type === 'meta') {
        return { ...line, oldNumber: null, newNumber: null }
      }
      if (line.type === 'add') {
        const entry = { ...line, oldNumber: null, newNumber: newLine }
        newLine += 1
        return entry
      }
      if (line.type === 'del') {
        const entry = { ...line, oldNumber: oldLine, newNumber: null }
        oldLine += 1
        return entry
      }
      const entry = { ...line, oldNumber: oldLine, newNumber: newLine }
      oldLine += 1
      newLine += 1
      return entry
    })
  })
}

export function DiffView({ diff, compact = false }: DiffViewProps): JSX.Element {
  const hunks = numberLines(diff)
  const totalLines = hunks.reduce((sum, hunk) => sum + hunk.length, 0)

  return (
    <div className={`diff-view${compact ? ' diff-view-compact' : ''}`}>
      <div className="diff-head">
        <span className="diff-file">
          {diff.isNew ? <FilePlus2 size={14} /> : <FileText size={14} />}
          <span title={diff.path}>{diff.isNew ? basename(diff.path) : diff.path}</span>
        </span>
        <span className="diff-stats">
          {diff.added > 0 ? <span className="diff-plus">+{diff.added}</span> : null}
          {diff.removed > 0 ? <span className="diff-minus">−{diff.removed}</span> : null}
        </span>
      </div>
      {totalLines === 0 ? (
        <p className="diff-empty">Aucune différence détectée.</p>
      ) : (
        <div className="diff-body" style={{ maxHeight: compact ? 220 : 380 }}>
          {hunks.map((lines, hunkIndex) => (
            <div className="diff-hunk" key={hunkIndex}>
              {lines.map((line, index) =>
                line.type === 'meta' ? (
                  <div className="diff-row diff-row-meta" key={index}>
                    <span className="diff-text">{line.text}</span>
                  </div>
                ) : (
                  <div className={`diff-row diff-${line.type}`} key={index}>
                    <span className="diff-num">{line.oldNumber ?? ''}</span>
                    <span className="diff-num">{line.newNumber ?? ''}</span>
                    <span className="diff-sign">
                      {line.type === 'add' ? '+' : line.type === 'del' ? '−' : ' '}
                    </span>
                    <span className="diff-text">{line.text || ' '}</span>
                  </div>
                )
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
