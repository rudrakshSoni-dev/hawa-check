import type { Action } from '@/amplify/functions/shared/naqi';
import Pawan3D from './Pawan3D';

/** Pawan (पवन, "wind"), the Hawa Check cloud: cheerful in clean air, puzzled at Caution, masked and glum in smog. Drawn in 3D by Pawan3D. */
export type Mood = 'happy' | 'worried' | 'sad' | 'rainy' | 'neutral';

/** The air's verdict sets his mood; rain on the way makes him rainy, unless the air is bad (bad air wins). */
export const moodFor = (a: Action | undefined, wet = false): Mood =>
  a === 'Indoors' ? 'sad' : wet ? 'rainy' : a === 'Go' ? 'happy' : a === 'Caution' ? 'worried' : 'neutral';

/** What Pawan says, in the Hinglish a coach would use; the advice next to it stays in plain English. */
export function line(mood: Mood, restricted = false): string {
  if (restricted) return 'Order lagaa hai. Aaj sab andar!';
  return {
    happy: 'Hawa ekdum fresh! Chalo, khelte hain.',
    worried: 'Thoda sambhal ke. Chhota session, zyada breaks.',
    sad: 'Hawa kharab hai. Aaj andar hi khelo.',
    rainy: 'Baarish aane wali hai! Chhatri le lo, ground geela hoga.',
    neutral: 'Ek jagah chuno, main hawa check karta hoon.',
  }[mood];
}

// `stage` tints the card Pawan stands on.
const LOOK: Record<Mood, { stage: string; label: string }> = {
  happy: { stage: '#3d8cf0', label: 'happy' },
  worried: { stage: '#e69f00', label: 'puzzled' },
  sad: { stage: '#8f8574', label: 'sad, wearing a BAD AIR mask' },
  rainy: { stage: '#5b7aa6', label: 'rainy, with a tear rolling down' },
  neutral: { stage: '#6f8fac', label: 'waiting' },
};

export default function Mascot({ mood, say, className = '' }: { mood: Mood; say?: string; className?: string }) {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <Pawan3D mood={mood} label={`Pawan the cloud, ${LOOK[mood].label}`} className="w-36 shrink-0 lg:w-44" />
      {say && (
        <p className="mascot-bubble font-display relative rounded-2xl border-2 border-foreground/15 bg-surface px-3.5 py-2.5 text-lg leading-snug font-semibold text-foreground lg:text-xl">
          {say}
        </p>
      )}
    </div>
  );
}

/** Pawan on a card tinted with his mood: the first thing in the side panel. */
export function MascotStage({ mood, say, className = '' }: { mood: Mood; say: string; className?: string }) {
  return (
    <div className={`mascot-stage ${className}`} style={{ '--mood': LOOK[mood].stage } as React.CSSProperties}>
      <Mascot mood={mood} say={say} />
    </div>
  );
}
