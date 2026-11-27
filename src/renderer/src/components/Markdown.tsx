import { useState, type JSX, type ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import { Check, Copy } from 'lucide-react'

interface HastNode {
  value?: string
  children?: HastNode[]
}

function nodeText(node: HastNode | undefined): string {
  if (!node) return ''
  if (typeof node.value === 'string') return node.value
  if (!node.children) return ''
  return node.children.map(nodeText).join('')
}

function CodeBlock({
  node,
  children
}: {
  node?: HastNode
  children?: ReactNode
}): JSX.Element {
  const [copied, setCopied] = useState(false)
  const raw = nodeText(node)
  const child = Array.isArray(children) ? children[0] : children
  const className =
    child && typeof child === 'object' && 'props' in child
      ? String((child.props as { className?: string }).className ?? '')
      : ''
  const language = /language-([\w+-]+)/.exec(className)?.[1]

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(raw)
    } catch {
      const area = document.createElement('textarea')
      area.value = raw
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      area.remove()
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <div className="code-block">
      <div className="code-head">
        <span className="code-lang">{language ?? 'code'}</span>
        <button className="code-copy" onClick={() => void copy()} aria-label="Copier le code">
          {copied ? <Check size={13} /> : <Copy size={13} />}
          <span>{copied ? 'Copié' : 'Copier'}</span>
        </button>
      </div>
      <pre>{children}</pre>
    </div>
  )
}

const components: Components = {
  a: ({ href, children }) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault()
        if (href && /^https?:\/\//.test(href)) void window.atelier.openExternal(href)
      }}
    >
      {children}
    </a>
  ),
  pre: CodeBlock as Components['pre'],
  table: ({ children }) => (
    <div className="table-scroll">
      <table>{children}</table>
    </div>
  ),
  input: (props) => <input {...props} disabled />
}

export function Markdown({ children }: { children: string }): JSX.Element {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: false, ignoreMissing: true }]]}
        components={components}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
