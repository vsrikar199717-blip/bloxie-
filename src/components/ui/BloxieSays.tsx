import type { ReactNode } from 'react';
import { BloxieCharacter } from './BloxieCharacter';

/**
 * Bloxie with a speech bubble - the one voice that guides a family through
 * setup. Helper text from a character reads as company; the same sentence as
 * grey small print reads as terms and conditions.
 *
 * Keep each line short: one idea, said the way a friendly person would.
 *
 * Placements:
 *  - `inline` (default): sits in the page flow, Bloxie on the left.
 *  - `corner`: a small, quiet helper pinned bottom-right, out of the way of
 *    the thing being chosen. Use it when the screen's own content should lead.
 */
export function BloxieSays({
  children,
  className = '',
  size = 'md',
  placement = 'inline',
}: {
  children: ReactNode;
  className?: string;
  size?: 'sm' | 'md';
  placement?: 'inline' | 'corner';
}) {
  if (placement === 'corner') {
    return (
      <div
        className={`fixed bottom-4 right-4 md:bottom-6 md:right-6 z-30 flex flex-col items-end gap-1.5 pointer-events-none ${className}`}
      >
        <div className="relative max-w-[220px] bg-white border border-black/10 rounded-2xl rounded-br-md px-3.5 py-2 text-[13px] leading-snug text-[#4A4652] shadow-[0_8px_20px_-8px_rgba(0,0,0,0.25)] motion-safe:animate-[bubblePop_0.4s_cubic-bezier(0.34,1.56,0.64,1)_0.3s_both]">
          {children}
        </div>
        <div className="w-14 motion-safe:animate-[bloxieHop_0.6s_ease]">
          <BloxieCharacter className="w-full h-auto" />
        </div>
      </div>
    );
  }

  const bloxie = size === 'sm' ? 'w-12' : 'w-16 md:w-20';
  return (
    <div className={`flex items-end gap-2 ${className}`}>
      <div className={`shrink-0 ${bloxie} motion-safe:animate-[bloxieHop_0.6s_ease]`}>
        <BloxieCharacter className="w-full h-auto" />
      </div>
      <div className="relative bg-[#FFFDF6] border-2 border-[#F5D9A8] rounded-2xl px-4 py-2.5 text-[15px] leading-snug text-[#4A4652] font-medium shadow-[0_8px_18px_-10px_rgba(60,40,0,0.35)] motion-safe:animate-[bubblePop_0.4s_cubic-bezier(0.34,1.56,0.64,1)_0.15s_both]">
        <span
          aria-hidden="true"
          className="absolute -left-[9px] bottom-4 w-4 h-4 rotate-45 bg-[#FFFDF6] border-l-2 border-b-2 border-[#F5D9A8]"
        />
        {children}
      </div>
    </div>
  );
}
