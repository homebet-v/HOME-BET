import {RouletteStudio} from '@/components/roulette-studio';
import { slotProviderName } from '@homebet/proveedores/catalog';
export const metadata={title:`Ruletas · ${slotProviderName} · Homebet`};
export default function RouletteDemoPage(){return <RouletteStudio autoOpen/>}
