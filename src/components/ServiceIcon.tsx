import {
  Droplets,
  Sun,
  Route,
  Trash2,
  HeartPulse,
  ShoppingBasket,
  GraduationCap,
  HandCoins,
  PhoneCall,
  Camera,
} from 'lucide-react';

export function ServiceIcon({ serviceKey, className = 'w-5 h-5' }: { serviceKey: string; className?: string }) {
  switch (serviceKey) {
    case 'water':
      return <Droplets className={className} />;
    case 'lights':
      return <Sun className={className} />;
    case 'roads':
      return <Route className={className} />;
    case 'sanitation':
      return <Trash2 className={className} />;
    case 'health':
      return <HeartPulse className={className} />;
    case 'ration':
      return <ShoppingBasket className={className} />;
    case 'school':
      return <GraduationCap className={className} />;
    case 'scheme':
      return <HandCoins className={className} />;
    case 'emergency':
      return <PhoneCall className={className} />;
    case 'report':
      return <Camera className={className} />;
    default:
      return <Droplets className={className} />;
  }
}
