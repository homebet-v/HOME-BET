/** One skeleton per house section, shaped like what actually loads there instead of a generic dashboard placeholder. */

import type { ReactNode } from "react";

function bone(className: string) {
  return <span className={`block animate-pulse rounded-md bg-white/10 motion-reduce:animate-none ${className}`} />;
}

function Status({ label, children }: { label: string; children: ReactNode }) {
  return <div role="status" aria-live="polite" aria-busy="true">
    <p className="sr-only">{label}</p>
    <div aria-hidden="true">{children}</div>
  </div>;
}

const tiles = (count: number) => Array.from({ length: count }, (_, index) => index);

export function HouseHomeSkeleton() {
  return <Status label="Cargando el inicio">
    <div className="space-y-5 p-3">
      {bone("aspect-[3/1] w-full rounded-xl")}
      <div className="flex gap-2 overflow-hidden">
        {tiles(4).map((index) => <span key={index} className="shrink-0">{bone("h-9 w-24 rounded-[5px]")}</span>)}
      </div>
      <div className="space-y-3">
        {bone("h-4 w-40")}
        <div className="grid grid-cols-2 gap-3">
          {tiles(6).map((index) => <div key={index} className="space-y-2">
            {bone("aspect-[4/5] w-full rounded-xl")}
          </div>)}
        </div>
      </div>
    </div>
  </Status>;
}

export function HouseGamesSkeleton() {
  return <Status label="Cargando los juegos">
    <div className="space-y-5 p-4">
      {bone("h-10 w-full rounded-lg")}
      <div className="space-y-3">
        {bone("mx-auto h-4 w-28")}
        <div className="flex gap-2 overflow-hidden rounded-xl border border-white/10 bg-black/80 p-3">
          {tiles(6).map((index) => <span key={index} className="shrink-0">{bone("h-9 w-24 rounded-lg")}</span>)}
        </div>
      </div>
      <div className="space-y-3">
        {bone("mx-auto h-4 w-28")}
        <div className="flex gap-2 overflow-hidden rounded-xl border border-white/10 bg-black/80 p-3">
          {tiles(4).map((index) => <span key={index} className="shrink-0">{bone("h-9 w-28 rounded-lg")}</span>)}
        </div>
      </div>
      {bone("h-3 w-24")}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {tiles(8).map((index) => <span key={index}>{bone("aspect-[4/5] w-full rounded-xl")}</span>)}
      </div>
    </div>
  </Status>;
}

export function HouseDepositSkeleton() {
  return <Status label="Cargando la carga de fichas">
    <div className="mx-auto max-w-lg space-y-4 p-4">
      {bone("h-6 w-32")}
      <div className="space-y-3 rounded-2xl border border-white/10 bg-black p-4">
        {bone("h-3 w-28")}
        {bone("h-14 w-full rounded-lg")}
        <div className="flex gap-2">
          {tiles(3).map((index) => <span key={index} className="flex-1">{bone("h-10 w-full rounded-lg")}</span>)}
        </div>
        {bone("h-3 w-48")}
        {bone("h-12 w-full rounded-[6px]")}
      </div>
    </div>
  </Status>;
}

export function HouseWithdrawalSkeleton() {
  return <Status label="Cargando los retiros">
    <div className="mx-auto max-w-lg space-y-4 p-4">
      {bone("h-6 w-24")}
      <div className="space-y-3 rounded-2xl border border-white/10 bg-black p-4">
        {bone("h-3 w-36")}
        {bone("h-9 w-40")}
        {bone("h-3 w-full")}
        {bone("h-3 w-5/6")}
      </div>
      {bone("h-12 w-full rounded-[6px]")}
      {bone("h-4 w-28")}
      <div className="divide-y divide-white/10 rounded-[6px] border border-white/10 bg-black px-4">
        {tiles(3).map((index) => <div key={index} className="space-y-2 py-3">
          {bone("h-3 w-32")}
          {bone("h-3 w-20")}
        </div>)}
      </div>
    </div>
  </Status>;
}

export function HouseBonusesSkeleton() {
  return <Status label="Cargando los bonos">
    <div className="mx-auto max-w-lg space-y-4 p-4">
      {bone("h-6 w-24")}
      <div className="grid gap-3">
        {tiles(3).map((index) => <span key={index}>{bone("aspect-[400/207] w-full rounded-xl")}</span>)}
      </div>
    </div>
  </Status>;
}

export function HouseProfileSkeleton() {
  return <Status label="Cargando tu perfil">
    <div className="mx-auto max-w-lg space-y-4 p-4">
      <div className="space-y-4 rounded-[6px] border border-white/10 bg-black p-4">
        <div className="flex items-center gap-3 border-b border-white/10 pb-4">
          {bone("size-11 shrink-0 rounded-full")}
          <div className="min-w-0 flex-1 space-y-2">
            {bone("h-4 w-32")}
            {bone("h-3 w-20")}
          </div>
        </div>
        {bone("h-3 w-28")}
        {bone("h-9 w-40")}
        <div className="grid grid-cols-2 gap-2">
          {tiles(2).map((index) => <span key={index}>{bone("h-16 w-full rounded-xl")}</span>)}
        </div>
      </div>
      {bone("h-11 w-full rounded-xl")}
      <div className="grid gap-2">
        {tiles(3).map((index) => <div key={index} className="flex items-center gap-3 rounded-[6px] border border-white/10 bg-black px-3 py-3">
          {bone("size-9 shrink-0 rounded-lg")}
          <div className="min-w-0 flex-1 space-y-2">
            {bone("h-3 w-24")}
            {bone("h-3 w-36")}
          </div>
        </div>)}
      </div>
    </div>
  </Status>;
}
