import type { SofaApi } from '../../shared/types.ts'

declare global {
  interface Window {
    sofa: SofaApi
  }
}
