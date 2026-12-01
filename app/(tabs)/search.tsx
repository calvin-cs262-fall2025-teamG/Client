import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  communities as communitiesApi,
  items as itemsApi,
  type Community,
  type Item,
} from "../../services/supabase_service";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "../../context/AuthContext";
import { useDatabase } from "../../context/DatabaseContext";
import {
  ALL_COMMUNITIES,
  communityLabel,
  filterItemsByCommunity,
} from "../../services/communityFilter";
import { useItemCommunities } from "../../hooks/useItemCommunities";
import { parseTimestamp } from "../../services/readState";
import ItemCard from "../components/ItemCard";
import ItemRow from "../components/ItemRow";
import StorageImage from "../components/StorageImage";
import { notify } from "../../utils/confirm";
import {
  ITEM_CATEGORIES,
  matchesCategory,
  type ItemCategory,
} from "../../constants/categories";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

const CATEGORY_ICONS: Record<ItemCategory, IoniconName> = {
  Tools: "construct-outline",
  Outdoor: "leaf-outline",
  "Home & Garden": "flower-outline",
  Kitchen: "restaurant-outline",
  Books: "book-outline",
  Other: "cube-outline",
};

const NEW_ITEMS_LIMIT = 5;
// How many of each group the All results tab shows before "See all".
const ALL_TAB_ITEMS = 5;
const ALL_TAB_COMMUNITIES = 3;

type ResultTab = "All" | "Items" | "Communities";

function CommunityAvatar({
  community,
  size,
}: {
  community: Community;
  size: number;
}) {
  const shape = { width: size, height: size, borderRadius: size / 2 };
  return community.avatar_path ? (
    <StorageImage
      bucket="community-images"
      path={community.avatar_path}
      style={shape}
      contentFit="cover"
    />
  ) : (
    <View style={[shape, styles.avatarPlaceholder]}>
      <Ionicons name="people" size={size * 0.46} color="#fff" />
    </View>
  );
}

type JoinProps = {
  community: Community;
  requested: boolean;
  joining: boolean;
  onPress: (community: Community) => void;
};

function JoinButton({ community, requested, joining, onPress }: JoinProps) {
  const disabled = requested || joining;
  return (
    <TouchableOpacity
      style={[styles.joinButton, requested && styles.joinButtonRequested]}
      onPress={() => onPress(community)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={
        requested
          ? `Requested to join ${community.name}`
          : `Request to join ${community.name}`
      }
      accessibilityState={{ disabled }}
      activeOpacity={0.8}
    >
      {joining ? (
        <ActivityIndicator size="small" color="#fff" />
      ) : (
        <Text
          style={[
            styles.joinButtonText,
            requested && styles.joinButtonTextRequested,
          ]}
        >
          {requested ? "Requested" : "Request to join"}
        </Text>
      )}
    </TouchableOpacity>
  );
}

// The newest items, and for each one the communities it was found in.
type NewItems = { items: Item[]; sourcesById: Record<string, string[]> };

export default function DiscoverScreen() {
  const router = useRouter();
  const { myCommunities, requestToJoin } = useDatabase();
  const { user } = useAuth();
  const myId = user?.id;

  const [searchQuery, setSearchQuery] = useState("");
  const [category, setCategory] = useState<ItemCategory | null>(null);
  const [showAllCommunities, setShowAllCommunities] = useState(false);
  const [resultTab, setResultTab] = useState<ResultTab>("All");

  const [availableOnly, setAvailableOnly] = useState(false);
  const [activeCommunity, setActiveCommunity] = useState(ALL_COMMUNITIES);

  // The Filters sheet edits a draft that is applied by Show results.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftAvailableOnly, setDraftAvailableOnly] = useState(false);
  const [draftCommunity, setDraftCommunity] = useState(ALL_COMMUNITIES);

  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [allCommunities, setAllCommunities] = useState<Community[]>([]);
  // There is no server function that lists the user's pending join requests,
  // so "Requested" only lasts while this screen is mounted.
  const [requested, setRequested] = useState<Set<string>>(new Set());
  const [joining, setJoining] = useState<string | null>(null);

  const [newItems, setNewItems] = useState<NewItems>({ items: [], sourcesById: {} });
  // Only the latest load may update newItems, so a slow older one can't overwrite it.
  const newItemsLoadId = useRef(0);

  const loadItems = useCallback(async () => {
    try {
      const { data, error } = await itemsApi.getAll();
      if (error) throw error;
      setItems(data ?? []);
    } catch (e) {
      console.error("Failed to load items:", e);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCommunities = useCallback(async () => {
    try {
      const { data, error } = await communitiesApi.getAll();
      if (error) throw error;
      setAllCommunities(data ?? []);
    } catch (e) {
      console.error("Failed to load communities:", e);
      setAllCommunities([]);
    }
  }, []);

  // "New in your communities": every community's items, combined. A community
  // whose items fail to load is left out and the rest are still shown.
  const loadNewItems = useCallback(async () => {
    const loadId = ++newItemsLoadId.current;
    const perCommunity = await Promise.all(
      myCommunities.map(async (c): Promise<{ communityId: string; items: Item[] }> => {
        try {
          const { data, error } = await itemsApi.getByCommunity(c.id);
          if (error) throw error;
          return { communityId: c.id, items: data ?? [] };
        } catch (e) {
          console.error(`Failed to load items for community ${c.id}:`, e);
          return { communityId: c.id, items: [] };
        }
      }),
    );
    if (loadId !== newItemsLoadId.current) return;

    const byId = new Map<string, Item>();
    const sourcesById: Record<string, string[]> = {};
    for (const { communityId, items: communityItems } of perCommunity) {
      for (const it of communityItems) {
        if (it.owner_id === myId) continue;
        if (!byId.has(it.id)) byId.set(it.id, it);
        (sourcesById[it.id] ??= []).push(communityId);
      }
    }
    const newest = [...byId.values()]
      .sort((a, b) => parseTimestamp(b.created_at) - parseTimestamp(a.created_at))
      .slice(0, NEW_ITEMS_LIMIT);
    setNewItems({ items: newest, sourcesById });
  }, [myCommunities, myId]);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      void loadItems();
      void loadCommunities();
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [loadItems, loadCommunities]);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      void loadNewItems();
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [loadNewItems]);

  const query = searchQuery.trim().toLowerCase();
  const showingResults = query !== "" || category !== null;

  // Only the search results (their community filter and labels) need each
  // item's communities, so they aren't looked up on the default screen.
  const needsItemCommunities = showingResults || activeCommunity !== ALL_COMMUNITIES;
  const {
    communityIdsByItem,
    loading: communitiesLoading,
    refresh: refreshCommunities,
  } = useItemCommunities(needsItemCommunities ? items.map((it) => it.id) : []);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadItems(), loadCommunities(), refreshCommunities(), loadNewItems()]);
    setRefreshing(false);
  };

  const handleRequestToJoin = async (community: Community) => {
    setJoining(community.id);
    try {
      await requestToJoin(community.id);
      setRequested((prev) => new Set(prev).add(community.id));
    } catch (e) {
      void notify(
        "Couldn't send request",
        e instanceof Error ? e.message : "Please try again.",
      );
    } finally {
      setJoining(null);
    }
  };

  const communityNames = useMemo(() => {
    const names: Record<string, string> = {};
    myCommunities.forEach((c) => {
      names[c.id] = c.name;
    });
    return names;
  }, [myCommunities]);

  // Communities the user can ask to join: everything they aren't an active member of.
  const joinableCommunities = useMemo(() => {
    const mine = new Set(myCommunities.map((c) => c.id));
    return allCommunities.filter((c) => !mine.has(c.id));
  }, [allCommunities, myCommunities]);


  const matchingItems = useMemo(
    () =>
      filterItemsByCommunity(items, activeCommunity, communityIdsByItem).filter(
        (it) =>
          (!category || matchesCategory(it, category)) &&
          (!query ||
            it.name.toLowerCase().includes(query) ||
            (it.description ?? "").toLowerCase().includes(query)) &&
          (!availableOnly || it.status === "available"),
      ),
    [items, activeCommunity, communityIdsByItem, category, query, availableOnly],
  );

  // Communities only match typed text; a category tile alone finds none.
  const matchingCommunities = useMemo(
    () =>
      query
        ? joinableCommunities.filter(
            (c) =>
              c.name.toLowerCase().includes(query) ||
              (c.description ?? "").toLowerCase().includes(query),
          )
        : [],
    [joinableCommunities, query],
  );

  // Leaving the results view starts the next search on the All tab.
  const changeSearch = (text: string) => {
    setSearchQuery(text);
    if (!text.trim() && !category) setResultTab("All");
  };

  const clearCategory = () => {
    setCategory(null);
    if (!query) setResultTab("All");
  };

  const activeFilterCount =
    (availableOnly ? 1 : 0) + (activeCommunity !== ALL_COMMUNITIES ? 1 : 0);

  const openFilters = () => {
    setDraftAvailableOnly(availableOnly);
    setDraftCommunity(activeCommunity);
    setFiltersOpen(true);
  };

  const clearFilters = () => {
    setDraftAvailableOnly(false);
    setDraftCommunity(ALL_COMMUNITIES);
  };

  const applyFilters = () => {
    setAvailableOnly(draftAvailableOnly);
    setActiveCommunity(draftCommunity);
    setFiltersOpen(false);
  };

  const communityChips = [
    { id: ALL_COMMUNITIES, name: "All communities" },
    ...myCommunities,
  ];

  const showLabels = activeCommunity === ALL_COMMUNITIES && myCommunities.length >= 2;
  const labelFor = (it: Item) =>
    showLabels ? communityLabel(communityIdsByItem[it.id], communityNames) : undefined;
  // New items are labelled with the communities they were loaded from.
  const newItemLabel = (it: Item) =>
    showLabels ? communityLabel(newItems.sourcesById[it.id], communityNames) : undefined;
  // Empty result tabs are hidden. Items isn't hidden while it is still loading.
  const itemsPending =
    loading || (activeCommunity !== ALL_COMMUNITIES && communitiesLoading);
  const tabHidden: Record<ResultTab, boolean> = {
    All: false,
    Items: !itemsPending && matchingItems.length === 0,
    Communities: matchingCommunities.length === 0,
  };
  // If the selected tab is hidden, go back to All (React re-renders straight away).
  if (tabHidden[resultTab]) setResultTab("All");

  // A single community hides items until their communities load, so show a
  // spinner instead of "No items found" while they do.
  const itemsLoading =
    loading ||
    (resultTab !== "Communities" &&
      activeCommunity !== ALL_COMMUNITIES &&
      communitiesLoading &&
      matchingItems.length === 0);

  const renderCommunityRow = (c: Community) => (
    <View key={c.id} style={styles.communityRow}>
      <CommunityAvatar community={c} size={52} />
      <View style={styles.communityInfo}>
        <Text style={styles.communityName} numberOfLines={1}>
          {c.name}
        </Text>
        {!!c.description && (
          <Text style={styles.communityDescription} numberOfLines={2}>
            {c.description}
          </Text>
        )}
      </View>
      <JoinButton
        community={c}
        requested={requested.has(c.id)}
        joining={joining === c.id}
        onPress={handleRequestToJoin}
      />
    </View>
  );

  const renderAllCommunities = () => (
    <>
      <View style={styles.subHeader}>
        <TouchableOpacity
          onPress={() => setShowAllCommunities(false)}
          accessibilityRole="button"
          accessibilityLabel="Back to Discover"
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="chevron-back" size={24} color="#3b1b0d" />
        </TouchableOpacity>
        <Text style={styles.subHeaderTitle}>Communities to join</Text>
      </View>

      {joinableCommunities.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="people-outline" size={48} color="#9ca3af" />
          <Text style={styles.emptyText}>No communities to join yet.</Text>
        </View>
      ) : (
        <View style={styles.communityList}>
          {joinableCommunities.map(renderCommunityRow)}
        </View>
      )}
    </>
  );

  const startCommunityLine = (
    <View style={styles.startRow}>
      <Text style={styles.startText}>Don&apos;t see yours? </Text>
      <TouchableOpacity
        onPress={() => router.push("/create-community")}
        accessibilityRole="link"
      >
        <Text style={styles.startLink}>Start a community</Text>
      </TouchableOpacity>
    </View>
  );

  const renderDefault = () => (
    <>
      {/* COMMUNITIES TO JOIN */}
      {joinableCommunities.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Communities to join</Text>
            <View style={styles.sectionActions}>
              <TouchableOpacity
                style={styles.newButton}
                onPress={() => router.push("/create-community")}
                accessibilityRole="button"
                accessibilityLabel="New community"
              >
                <Ionicons name="add" size={14} color="#f97316" />
                <Text style={styles.newButtonText}>New</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShowAllCommunities(true)}
                accessibilityRole="button"
              >
                <Text style={styles.seeAll}>See all</Text>
              </TouchableOpacity>
            </View>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.joinCards}
          >
            {joinableCommunities.map((c) => (
              <View key={c.id} style={styles.joinCard}>
                <CommunityAvatar community={c} size={48} />
                <Text style={styles.joinCardName} numberOfLines={1}>
                  {c.name}
                </Text>
                <Text style={styles.joinCardDescription} numberOfLines={2}>
                  {c.description ?? ""}
                </Text>
                <JoinButton
                  community={c}
                  requested={requested.has(c.id)}
                  joining={joining === c.id}
                  onPress={handleRequestToJoin}
                />
              </View>
            ))}
          </ScrollView>
          {startCommunityLine}
        </View>
      ) : (
        // Nothing to join: keep a way to start one where the section would be.
        <View style={styles.section}>{startCommunityLine}</View>
      )}

      {/* BROWSE BY CATEGORY */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Browse by category</Text>
        </View>
        <View style={styles.tileGrid}>
          {ITEM_CATEGORIES.map((c) => (
            <TouchableOpacity
              key={c}
              style={styles.tile}
              onPress={() => setCategory(c)}
              accessibilityRole="button"
              accessibilityLabel={`Browse ${c}`}
              activeOpacity={0.8}
            >
              <Ionicons name={CATEGORY_ICONS[c]} size={26} color="#3b1b0d" />
              <Text style={styles.tileText} numberOfLines={1}>
                {c}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* NEW IN YOUR COMMUNITIES */}
      {newItems.items.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>New in your communities</Text>
          </View>
          <View style={styles.rows}>
            {newItems.items.map((it) => (
              <ItemRow key={it.id} item={it} communityName={newItemLabel(it)} />
            ))}
          </View>
        </View>
      )}
    </>
  );

  const renderItemsEmpty = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="cube-outline" size={48} color="#9ca3af" />
      <Text style={styles.emptyText}>No items found</Text>
    </View>
  );

  const renderCommunitiesEmpty = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="people-outline" size={48} color="#9ca3af" />
      <Text style={styles.emptyText}>
        {query
          ? "No communities match your search."
          : "Type to search communities."}
      </Text>
    </View>
  );

  const renderGroupHeader = (title: string, count: number, limit: number, tab: ResultTab) => (
    <View style={styles.groupHeader}>
      <Text style={styles.groupTitle}>{title}</Text>
      {count > limit && (
        <TouchableOpacity
          onPress={() => setResultTab(tab)}
          accessibilityRole="button"
          accessibilityLabel={`See all ${title.toLowerCase()}`}
        >
          <Text style={styles.seeAll}>See all</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  const renderAllTab = () => {
    if (matchingItems.length === 0 && matchingCommunities.length === 0) {
      return (
        <View style={styles.emptyContainer}>
          <Ionicons name="search-outline" size={48} color="#9ca3af" />
          <Text style={styles.emptyText}>
            {query ? `No results for "${searchQuery.trim()}"` : "No items found"}
          </Text>
        </View>
      );
    }
    return (
      <>
        {matchingItems.length > 0 && (
          <View style={styles.group}>
            {renderGroupHeader("Items", matchingItems.length, ALL_TAB_ITEMS, "Items")}
            {matchingItems.slice(0, ALL_TAB_ITEMS).map((it) => (
              <ItemRow
                key={it.id}
                item={it}
                communityName={labelFor(it)}
                showStatus
              />
            ))}
          </View>
        )}
        {matchingCommunities.length > 0 && (
          <View style={styles.group}>
            {renderGroupHeader(
              "Communities",
              matchingCommunities.length,
              ALL_TAB_COMMUNITIES,
              "Communities",
            )}
            <View style={styles.groupCommunities}>
              {matchingCommunities
                .slice(0, ALL_TAB_COMMUNITIES)
                .map(renderCommunityRow)}
            </View>
          </View>
        )}
      </>
    );
  };

  const resultTabs = (
    [
      { tab: "All", label: "All" },
      { tab: "Items", label: `Items (${matchingItems.length})` },
      { tab: "Communities", label: `Communities (${matchingCommunities.length})` },
    ] satisfies { tab: ResultTab; label: string }[]
  ).filter(({ tab }) => !tabHidden[tab]);

  const renderResults = () => (
    <>
      <View style={styles.resultsBar}>
        <View style={styles.resultTabs} accessibilityRole="tablist">
          {resultTabs.map(({ tab, label }) => {
            const selected = resultTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[styles.resultTab, selected && styles.resultTabActive]}
                onPress={() => setResultTab(tab)}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
              >
                <Text
                  style={[
                    styles.resultTabText,
                    selected && styles.resultTabTextActive,
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <TouchableOpacity
          style={styles.filtersButton}
          onPress={openFilters}
          accessibilityRole="button"
          accessibilityLabel="Filters"
          accessibilityValue={
            activeFilterCount > 0
              ? { text: `${activeFilterCount} on` }
              : undefined
          }
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          activeOpacity={0.8}
        >
          <Ionicons name="options-outline" size={22} color="#3b1b0d" />
          {activeFilterCount > 0 && (
            <View style={styles.filtersBadge} testID="filters-badge">
              <Text style={styles.filtersBadgeText}>{activeFilterCount}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {category && (
        <View style={styles.categoryRow}>
          <TouchableOpacity
            style={styles.categoryChip}
            onPress={clearCategory}
            accessibilityRole="button"
            accessibilityLabel={`Clear ${category} filter`}
            activeOpacity={0.8}
          >
            <Text style={styles.categoryChipText}>{category}</Text>
            <Ionicons name="close" size={14} color="#c2410c" />
          </TouchableOpacity>
        </View>
      )}

      {itemsLoading ? (
        <View style={{ paddingTop: 30 }}>
          <ActivityIndicator />
        </View>
      ) : resultTab === "All" ? (
        renderAllTab()
      ) : resultTab === "Items" ? (
        matchingItems.length === 0 ? (
          renderItemsEmpty()
        ) : (
          <View style={styles.grid}>
            {matchingItems.map((it) => (
              <ItemCard
                key={it.id}
                item={it}
                showCommunity={showLabels}
                communityName={labelFor(it)}
              />
            ))}
          </View>
        )
      ) : matchingCommunities.length === 0 ? (
        renderCommunitiesEmpty()
      ) : (
        <View style={styles.communityList}>
          {matchingCommunities.map(renderCommunityRow)}
        </View>
      )}
    </>
  );

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        testID="discover-scroll"
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {showAllCommunities ? (
          renderAllCommunities()
        ) : (
          <>
            <Text style={styles.title}>Discover</Text>

            <View style={styles.searchBar}>
              <Ionicons name="search" size={20} color="#6b7280" />
              <TextInput
                style={styles.searchInput}
                placeholder="Search items or communities"
                placeholderTextColor="#9ca3af"
                value={searchQuery}
                onChangeText={changeSearch}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity
                  onPress={() => changeSearch("")}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="close-circle" size={18} color="#6b7280" />
                </TouchableOpacity>
              )}
            </View>

            {showingResults ? renderResults() : renderDefault()}
          </>
        )}

        <View style={{ height: 30 }} />
      </ScrollView>

      {/* FILTERS SHEET */}
      <Modal
        visible={filtersOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setFiltersOpen(false)}
      >
        <View style={styles.sheetContainer}>
          <Pressable
            style={styles.sheetBackdrop}
            onPress={() => setFiltersOpen(false)}
            accessibilityLabel="Close filters"
          />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Filters</Text>

            <TouchableOpacity
              style={styles.sheetToggle}
              onPress={() => setDraftAvailableOnly((v) => !v)}
              accessibilityRole="checkbox"
              accessibilityLabel="Available only"
              accessibilityState={{ checked: draftAvailableOnly }}
              activeOpacity={0.8}
            >
              <Text style={styles.sheetToggleText}>Available only</Text>
              <Ionicons
                name={draftAvailableOnly ? "checkbox" : "square-outline"}
                size={22}
                color={draftAvailableOnly ? "#f97316" : "#3b1b0d"}
              />
            </TouchableOpacity>

            {myCommunities.length >= 2 && (
              <>
                <Text style={styles.sheetSection}>Community</Text>
                <View style={styles.sheetChips}>
                  {communityChips.map((c) => {
                    const selected = draftCommunity === c.id;
                    return (
                      <TouchableOpacity
                        key={c.id}
                        style={[
                          styles.filterChip,
                          selected && styles.filterChipActive,
                        ]}
                        onPress={() => setDraftCommunity(c.id)}
                        accessibilityRole="button"
                        accessibilityLabel={c.name}
                        accessibilityState={{ selected }}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[
                            styles.filterChipText,
                            selected && styles.filterChipTextActive,
                          ]}
                          numberOfLines={1}
                        >
                          {c.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            <View style={styles.sheetActions}>
              <TouchableOpacity
                style={styles.clearButton}
                onPress={clearFilters}
                accessibilityRole="button"
                activeOpacity={0.8}
              >
                <Text style={styles.clearButtonText}>Clear all</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.showButton}
                onPress={applyFilters}
                accessibilityRole="button"
                activeOpacity={0.8}
              >
                <Text style={styles.showButtonText}>Show results</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// -------- STYLES --------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },

  title: {
    fontSize: 28,
    fontWeight: "800",
    color: "#3b1b0d",
    marginHorizontal: 16,
    marginTop: 12,
  },

  searchBar: {
    flexDirection: "row",
    backgroundColor: "#f3f4f6",
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 30,
    alignItems: "center",
  },
  searchInput: {
    marginLeft: 10,
    flex: 1,
    fontSize: 16,
    color: "#111827",
  },

  section: {
    marginTop: 24,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 16,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#3b1b0d",
  },
  seeAll: {
    fontSize: 14,
    fontWeight: "600",
    color: "#f97316",
  },
  sectionActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  newButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#f97316",
  },
  newButtonText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#f97316",
  },
  startRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    marginHorizontal: 16,
    marginTop: 10,
  },
  startText: {
    fontSize: 14,
    color: "#6b7280",
  },
  startLink: {
    fontSize: 14,
    fontWeight: "600",
    color: "#f97316",
  },

  joinCards: {
    paddingHorizontal: 16,
    gap: 12,
  },
  joinCard: {
    width: 200,
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 14,
    gap: 6,
  },
  joinCardName: {
    marginTop: 4,
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
  },
  joinCardDescription: {
    fontSize: 13,
    color: "#6b7280",
    minHeight: 34,
  },

  tileGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 12,
    paddingHorizontal: 16,
  },
  tile: {
    width: "31.5%",
    aspectRatio: 1,
    backgroundColor: "#FBEBD9",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 8,
  },
  tileText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#3b1b0d",
  },

  rows: {
    paddingHorizontal: 16,
  },

  resultsBar: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginTop: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f3f4f6",
  },
  resultTabs: {
    flex: 1,
    flexDirection: "row",
    gap: 18,
  },
  resultTab: {
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  resultTabActive: {
    borderBottomColor: "#f97316",
  },
  resultTabText: {
    fontSize: 14,
    fontWeight: "500",
    color: "#9ca3af",
  },
  resultTabTextActive: {
    color: "#3b1b0d",
    fontWeight: "700",
  },
  categoryRow: {
    flexDirection: "row",
    marginHorizontal: 16,
    marginTop: 12,
  },
  group: {
    marginTop: 18,
    paddingHorizontal: 16,
  },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  groupTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#3b1b0d",
  },
  groupCommunities: {
    marginTop: 6,
    gap: 10,
  },
  categoryChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: "#fff7ed",
    borderWidth: 1,
    borderColor: "#fed7aa",
  },
  categoryChipText: {
    color: "#c2410c",
    fontWeight: "600",
    fontSize: 13,
  },

  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 12,
    paddingHorizontal: 16,
    paddingTop: 16,
  },

  filtersButton: {
    padding: 4,
  },
  filtersBadge: {
    position: "absolute",
    top: -4,
    right: -6,
    backgroundColor: "#f97316",
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#fff",
  },
  filtersBadgeText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "700",
  },

  sheetContainer: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.3)",
  },
  sheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 32,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#e5e7eb",
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 12,
  },
  sheetToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
  },
  sheetToggleText: {
    fontSize: 16,
    color: "#111827",
  },
  sheetSection: {
    marginTop: 12,
    marginBottom: 8,
    fontSize: 13,
    fontWeight: "600",
    color: "#6b7280",
  },
  sheetChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  sheetActions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 24,
  },
  clearButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    alignItems: "center",
  },
  clearButtonText: {
    color: "#3b1b0d",
    fontWeight: "700",
    fontSize: 15,
  },
  showButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 30,
    backgroundColor: "#f97316",
    alignItems: "center",
  },
  showButtonText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 15,
  },

  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    backgroundColor: "#fff",
  },
  filterChipActive: {
    backgroundColor: "#fff7ed",
    borderColor: "#fed7aa",
  },
  filterChipText: {
    color: "#3b1b0d",
    fontWeight: "600",
    fontSize: 13,
  },
  filterChipTextActive: {
    color: "#c2410c",
  },

  emptyContainer: {
    paddingTop: 60,
    alignItems: "center",
  },
  emptyText: {
    marginTop: 10,
    fontSize: 16,
    fontWeight: "600",
    color: "#4b5563",
  },

  subHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 12,
    marginTop: 12,
  },
  subHeaderTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#3b1b0d",
  },

  communityList: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 12,
  },
  communityRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 12,
    gap: 12,
  },
  avatarPlaceholder: {
    backgroundColor: "#3b1b0d",
    justifyContent: "center",
    alignItems: "center",
  },
  communityInfo: {
    flex: 1,
  },
  communityName: {
    fontSize: 16,
    fontWeight: "600",
    color: "#111827",
  },
  communityDescription: {
    marginTop: 2,
    fontSize: 13,
    color: "#6b7280",
  },
  joinButton: {
    backgroundColor: "#f97316",
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 14,
    minWidth: 92,
    alignItems: "center",
  },
  joinButtonRequested: {
    backgroundColor: "#f3f4f6",
  },
  joinButtonText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 13,
  },
  joinButtonTextRequested: {
    color: "#6b7280",
  },
});
