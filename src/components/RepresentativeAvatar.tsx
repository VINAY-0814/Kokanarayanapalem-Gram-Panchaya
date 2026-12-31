import { useState } from 'react';

interface RepresentativeAvatarProps {
  src?: string | null;
  name: string;
  alt?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'hero';
  ringColor?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<RepresentativeAvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[10px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-12 h-12 text-sm',
  lg: 'w-16 h-16 text-base',
  xl: 'w-24 h-24 text-xl',
  hero: 'w-28 h-28 sm:w-36 sm:h-36 text-2xl',
};

function getInitials(name: string): string {
  const cleaned = name
    .replace(/^(Smt\.|Sri|శ్రీమతి|శ్రీ)\s+/i, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

export function RepresentativeAvatar({
  src,
  name,
  alt,
  size = 'md',
  ringColor = '#1B6B3A',
  className = '',
}: RepresentativeAvatarProps) {
  const [failed, setFailed] = useState(false);
  const sizeClass = SIZE_CLASSES[size];
  const showImg = Boolean(src) && !failed;

  if (showImg) {
    return (
      <img
        src={src as string}
        alt={alt || name}
        loading="lazy"
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-full object-cover object-top bg-[#FFFDF5] shrink-0 border-2 shadow-xs ${className}`}
        style={{ borderColor: ringColor }}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={alt || name}
      className={`${sizeClass} rounded-full shrink-0 border-2 flex items-center justify-center font-extrabold text-white shadow-xs select-none ${className}`}
      style={{ borderColor: '#FFFFFF', backgroundColor: ringColor }}
    >
      {getInitials(name)}
    </div>
  );
}
