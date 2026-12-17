import { authFont } from '../../fonts'

export default function HandoffLayout({ children }: { children: React.ReactNode }) {
  return <div className={authFont.variable}>{children}</div>
}
