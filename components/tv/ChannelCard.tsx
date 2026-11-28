"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { LiveChannel } from "@/constants/liveChannels";
import clsx from "clsx";

interface ChannelCardProps {
  channel: LiveChannel;
  isActive: boolean;
  onSelect: (channel: LiveChannel) => void;
}

export function ChannelCard({ channel, isActive, onSelect }: ChannelCardProps) {
  const [hasImgError, setHasImgError] = useState(false);

  // Fallback badge gradient based on channel ID or category
  const getBadgeGradient = (id: string, category: string) => {
    if (id.includes("news") || category === "NEWS") return "from-red-600 to-rose-700";
    if (id.includes("sports") || category === "SPORTS") return "from-emerald-600 to-teal-700";
    if (id.includes("sansad") || category === "NATIONAL") return "from-amber-600 to-orange-700";
    if (category === "ENTERTAINMENT") return "from-violet-600 to-purple-700";
    if (category === "DOCUMENTARY") return "from-cyan-600 to-blue-700";
    if (category === "MUSIC") return "from-pink-600 to-rose-700";
    if (category === "KIDS") return "from-amber-500 to-yellow-600";
    if (id.includes("kisan")) return "from-green-600 to-emerald-700";
    if (id.includes("bharati") || category === "CULTURE") return "from-purple-600 to-indigo-700";
    return "from-blue-600 to-indigo-700";
  };

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    // If not middle-click or cmd-click, intercept to do seamless in-app stream change
    if (!e.metaKey && !e.ctrlKey && e.button === 0) {
      e.preventDefault();
      onSelect(channel);
    }
  };

  const categoryLabel = channel.category.charAt(0) + channel.category.slice(1).toLowerCase();

  return (
    <Link
      href={`/tv?channel=${channel.id}`}
      onClick={handleClick}
      aria-label={`Watch ${channel.name}${channel.hindiName ? ` (${channel.hindiName})` : ""} live`}
      aria-current={isActive ? "page" : undefined}
      title={channel.hindiName ? `${channel.name} · ${channel.hindiName}` : channel.name}
      className={clsx(
        "group relative w-full rounded-xl p-2 flex items-center gap-3 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary select-none cursor-pointer",
        isActive ? "bg-primary/10" : "hover:bg-muted/60"
      )}
    >
      {/* Active accent bar */}
      <span
        aria-hidden
        className={clsx(
          "absolute left-0 top-2 bottom-2 w-1 rounded-full transition-colors",
          isActive ? "bg-red-500" : "bg-transparent"
        )}
      />

      {/* Thumbnail with channel number */}
      <div className="relative w-16 h-11 rounded-lg overflow-hidden bg-muted ring-1 ring-border/40 shrink-0 flex items-center justify-center">
        {!hasImgError && channel.logo ? (
          <Image
            src={channel.logo}
            alt=""
            fill
            unoptimized
            onError={() => setHasImgError(true)}
            sizes="64px"
            className="object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div
            className={clsx(
              "w-full h-full bg-gradient-to-br flex items-center justify-center text-white text-[11px] font-bold px-1 text-center leading-tight",
              getBadgeGradient(channel.id, channel.category)
            )}
          >
            {channel.name}
          </div>
        )}
        <span className="absolute bottom-0 left-0 px-1 rounded-tr-md bg-black/75 text-white text-[9px] font-mono font-bold leading-[14px]">
          {channel.channelNumber}
        </span>
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-sm leading-none shrink-0" aria-hidden>
            {channel.countryFlag}
          </span>
          <h3
            className={clsx(
              "text-sm font-semibold truncate leading-tight",
              isActive ? "text-foreground" : "text-foreground/90 group-hover:text-foreground"
            )}
          >
            {channel.name}
          </h3>
        </div>
        <p className="text-xs text-muted-foreground truncate mt-0.5">
          {channel.currentProgram || channel.description}
        </p>
        <p className="text-[11px] text-muted-foreground/80 truncate mt-0.5">
          {categoryLabel} · {channel.country} · {channel.language[0]}
        </p>
      </div>

      {/* Right status */}
      {isActive ? (
        <span className="flex items-center gap-1 text-[10px] font-bold text-red-500 uppercase tracking-wider shrink-0">
          <span className="inline-flex items-end gap-0.5 h-3" aria-hidden>
            <span className="w-0.5 h-2 bg-red-500 animate-pulse rounded-full" />
            <span className="w-0.5 h-3 bg-red-500 animate-pulse [animation-delay:150ms] rounded-full" />
            <span className="w-0.5 h-1.5 bg-red-500 animate-pulse [animation-delay:300ms] rounded-full" />
          </span>
          Live
        </span>
      ) : (
        <span className="text-[10px] font-medium text-muted-foreground/70 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
          {channel.resolution || "HD"}
        </span>
      )}
    </Link>
  );
}
export default ChannelCard;
