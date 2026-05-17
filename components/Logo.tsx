import Image from "next/image";

export default function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      {/* Decorative — the adjacent "Diagnostika" text names the link/brand. */}
      <Image
        src="/Logo_col.svg"
        alt=""
        width={32}
        height={32}
        className="w-8 h-8"
      />
      <span className="text-[15px] font-bold tracking-tight">Diagnostika</span>
    </div>
  );
}
