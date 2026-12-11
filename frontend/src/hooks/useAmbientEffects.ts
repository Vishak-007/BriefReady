import { useEffect, type RefObject } from 'react';

/**
 * Manages the ambient cursor spotlight, wireframe backdrop parallax,
 * and subtle button ripple feedback without cluttering App.tsx.
 */
export function useAmbientEffects(
  spotlightRef: RefObject<HTMLDivElement | null>,
  handsBackdropRef: RefObject<HTMLDivElement | null>
): void {
  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      if (spotlightRef.current) {
        spotlightRef.current.style.setProperty('--mouse-x', `${event.clientX}px`);
        spotlightRef.current.style.setProperty('--mouse-y', `${event.clientY}px`);
      }
      if (handsBackdropRef.current) {
        handsBackdropRef.current.style.setProperty(
          '--image-x',
          `${(event.clientX / window.innerWidth) * 100}%`
        );
        handsBackdropRef.current.style.setProperty(
          '--image-y',
          `${(event.clientY / window.innerHeight) * 100}%`
        );
      }
    };
    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [spotlightRef, handsBackdropRef]);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const handleButtonClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const button = target.closest('button');
      if (!button || button.disabled) return;
      const bounds = button.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;

      const clickX = event.detail === 0 ? bounds.width / 2 : event.clientX - bounds.left;
      const clickY = event.detail === 0 ? bounds.height / 2 : event.clientY - bounds.top;
      const rippleSize = Math.ceil(
        Math.hypot(
          Math.max(clickX, bounds.width - clickX),
          Math.max(clickY, bounds.height - clickY)
        ) * 2
      );

      const clip = document.createElement('span');
      clip.className = 'button-ripple-clip';
      clip.style.left = `${bounds.left}px`;
      clip.style.top = `${bounds.top}px`;
      clip.style.width = `${bounds.width}px`;
      clip.style.height = `${bounds.height}px`;
      clip.style.borderRadius = getComputedStyle(button).borderRadius;

      const isPrimary =
        button.classList.contains('bg-[#7C3A58]') ||
        button.classList.contains('bg-[#6B2146]') ||
        button.classList.contains('text-white');
      const ripple = document.createElement('span');
      ripple.className = `button-ripple${isPrimary ? ' button-ripple-primary' : ''}`;
      ripple.style.width = `${rippleSize}px`;
      ripple.style.height = `${rippleSize}px`;
      ripple.style.left = `${clickX}px`;
      ripple.style.top = `${clickY}px`;

      clip.appendChild(ripple);
      document.body.appendChild(clip);
      ripple.addEventListener('animationend', () => clip.remove(), { once: true });
    };

    document.addEventListener('click', handleButtonClick, true);
    return () => document.removeEventListener('click', handleButtonClick, true);
  }, []);
}

