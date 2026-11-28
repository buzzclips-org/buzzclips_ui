"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  LiveChannel,
  ChannelCategory,
  CHANNEL_CATEGORIES,
  CHANNEL_REGIONS,
} from "@/constants/liveChannels";
import { ChannelCard } from "./ChannelCard";
import { Input } from "@/components/ui/input";
import { Search, Tv, X, Radio } from "lucide-react";
import { ChipScroller, Chip } from "./ChipScroller";
import { useLanguage } from "@/store/language-context";

interface ChannelGuideProps {
  channels: LiveChannel[];
  activeChannel: LiveChannel;
  onSelectChannel: (channel: LiveChannel) => void;
}

export function ChannelGuide({
  channels,
  activeChannel,
  onSelectChannel,
}: ChannelGuideProps) {
  const { t, formatNumber } = useLanguage();
  const [selectedCategory, setSelectedCategory] = useState<ChannelCategory>("ALL");
  const [selectedRegion, setSelectedRegion] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const filteredChannels = useMemo(() => {
    return channels.filter((channel) => {
      // Region / Country filter
      if (selectedRegion !== "ALL" && channel.countryCode !== selectedRegion) {
        return false;
      }
      // Category filter
      if (selectedCategory !== "ALL" && channel.category !== selectedCategory) {
        return false;
      }
      // Search filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchesName = channel.name.toLowerCase().includes(query);
        const matchesHindi = channel.hindiName.toLowerCase().includes(query);
        const matchesNumber = channel.channelNumber.includes(query);
        const matchesDesc = channel.description.toLowerCase().includes(query);
        const matchesBroadcaster = channel.broadcaster.toLowerCase().includes(query);
        const matchesCountry = channel.country.toLowerCase().includes(query);
        const matchesLang = channel.language.some((l) =>
          l.toLowerCase().includes(query)
        );
        return (
          matchesName ||
          matchesHindi ||
          matchesNumber ||
          matchesDesc ||
          matchesBroadcaster ||
          matchesCountry ||
          matchesLang
        );
      }
      return true;
    });
  }, [channels, selectedRegion, selectedCategory, searchQuery]);

  // Compute region counts
  const regionCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: channels.length };
    channels.forEach((ch) => {
      counts[ch.countryCode] = (counts[ch.countryCode] || 0) + 1;
    });
    return counts;
  }, [channels]);

  // Compute category counts within selected region (or overall)
  const categoryCounts = useMemo(() => {
    const regionFiltered =
      selectedRegion === "ALL"
        ? channels
        : channels.filter((c) => c.countryCode === selectedRegion);

    const counts: Record<string, number> = { ALL: regionFiltered.length };
    regionFiltered.forEach((ch) => {
      counts[ch.category] = (counts[ch.category] || 0) + 1;
    });
    return counts;
  }, [channels, selectedRegion]);

  const hasFilters = selectedRegion !== "ALL" || selectedCategory !== "ALL" || searchQuery.trim() !== "";
  const resetFilters = () => {
    setSelectedRegion("ALL");
    setSelectedCategory("ALL");
    setSearchQuery("");
  };

  // Keep the playing channel visible in the list (e.g. after Prev/Next).
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !active) return;
    const top = active.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + active.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTo({ top: Math.max(0, top - 8), behavior: "smooth" });
    }
  }, [activeChannel.id, filteredChannels]);

  return (
    <section aria-labelledby="live-channel-guide-title" className="flex flex-col gap-3 min-h-0">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Tv className="w-4 h-4 text-primary shrink-0" />
          <h2 id="live-channel-guide-title" className="text-base font-semibold text-foreground leading-tight truncate">
            {t("tv.channelGuide")}
          </h2>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-500 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
            {formatNumber(filteredChannels.length)} {t("tv.liveBadge")}
          </span>
        </div>
        {hasFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="text-xs text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Search */}
      <div className="relative w-full">
        <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search channels, countries, languages"
          aria-label="Search channels"
          className="pl-9 pr-9 h-9 text-sm bg-muted/40 border-border/50 rounded-full focus-visible:ring-1 focus-visible:ring-primary w-full"
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
            aria-label="Clear search"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Country chips */}
      <ChipScroller ariaLabel="Filter by country or region">
        {CHANNEL_REGIONS.map((region) => {
          const count = regionCounts[region.id] || 0;
          if (region.id !== "ALL" && count === 0) return null;
          return (
            <Chip
              key={region.id}
              selected={selectedRegion === region.id}
              onClick={() => setSelectedRegion(region.id)}
              count={count}
            >
              <span aria-hidden>{region.flag}</span>
              <span>{region.id === "ALL" ? "All countries" : region.name}</span>
            </Chip>
          );
        })}
      </ChipScroller>

      {/* Category chips */}
      <ChipScroller ariaLabel="Filter by category">
        {CHANNEL_CATEGORIES.map((cat) => {
          const count = categoryCounts[cat.id] || 0;
          if (cat.id !== "ALL" && count === 0) return null;
          return (
            <Chip
              key={cat.id}
              selected={selectedCategory === cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              count={count}
            >
              {cat.id === "ALL" ? "All genres" : cat.label}
            </Chip>
          );
        })}
      </ChipScroller>

      {/* Channel list */}
      <div
        ref={listRef}
        role="list"
        aria-label="Free-To-Air Live TV Channels List"
        className="flex flex-col gap-1 -mx-2 px-2 overflow-y-auto overscroll-contain max-h-[560px] lg:max-h-[calc(100vh-20rem)] lg:min-h-[420px] scrollbar-thin"
      >
        {filteredChannels.length > 0 ? (
          filteredChannels.map((channel) => (
            <div key={channel.id} role="listitem">
              <ChannelCard
                channel={channel}
                isActive={activeChannel.id === channel.id}
                onSelect={onSelectChannel}
              />
            </div>
          ))
        ) : (
          <div className="py-12 text-center space-y-2">
            <Radio className="w-7 h-7 text-muted-foreground/60 mx-auto" />
            <p className="text-sm font-medium text-foreground">No channels match</p>
            <p className="text-xs text-muted-foreground">Try another country or genre, or clear your search.</p>
            <button
              onClick={resetFilters}
              className="text-xs text-primary font-medium hover:underline mt-1 cursor-pointer"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
export default ChannelGuide;
