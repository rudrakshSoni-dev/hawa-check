import type { Action } from '@/amplify/functions/shared/naqi';
import { SAFETY } from './Planner';

/**
 * The map in a rounded card. The status bar on top carries the verdict colour
 * at the chosen spot (brand blue before one is picked); nothing is drawn over
 * the map itself.
 */
export default function MapCard({ tint, status, children }: { tint?: Action; status: string; children: React.ReactNode }) {
  return (
    <div className="mapcard">
      <div className={`mapcard-bar ${tint ? SAFETY[tint].style : 'bg-brand text-white'}`} aria-live="polite">
        <span className="mapcard-dot" aria-hidden />
        <span className="truncate">{status}</span>
      </div>
      <div className="mapcard-map">{children}</div>
    </div>
  );
}
