import React, { useCallback, useEffect, useState } from "react";
import {
    View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator,
    Modal, Pressable, RefreshControl,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../context/AuthContext";
import { useDatabase } from "../context/DatabaseContext";
import StorageImage from "./components/StorageImage";
import {
    communities, community_members, profiles,
    type Community, type CommunityMemberRole,
} from "../services/supabase_service";
import { confirm, notify } from "../utils/confirm";

type Member = {
    user_id: string;
    role: CommunityMemberRole;
    display_name: string;
    avatar_path: string | null;
};

const ORANGE = "#E8792F";
const BROWN = "#3b1b0d";
const CREAM = "#FBEBD9";

const roleRank: Record<CommunityMemberRole, number> = { owner: 0, admin: 1, member: 2 };

type Person = { user_id: string; display_name: string; avatar_path: string | null };

type Details = { community: Community; members: Member[]; requests: Person[] };

type MemberAction = "make_admin" | "remove_admin" | "remove";

const actionLabels: Record<MemberAction, string> = {
    make_admin: "Make Admin",
    remove_admin: "Remove as Admin",
    remove: "Remove from community",
};

async function toPerson(userId: string): Promise<Person> {
    const { data: profile } = await profiles.getById(userId);
    return {
        user_id: userId,
        display_name: profile?.display_name ?? "Unknown",
        avatar_path: profile?.avatar_path ?? null,
    };
}

function sortMembers(members: Member[]): Member[] {
    return [...members].sort(
        (a, b) =>
            roleRank[a.role] - roleRank[b.role] || a.display_name.localeCompare(b.display_name)
    );
}

// What the current user may do to a member, matching the server rules:
// owners manage admins and members, admins only remove members, and
// nobody acts on the owner or on themselves.
function allowedActions(
    myRole: CommunityMemberRole | undefined,
    myId: string,
    target: Member
): MemberAction[] {
    if (target.user_id === myId || target.role === "owner") return [];
    if (myRole === "owner") {
        return target.role === "admin" ? ["remove_admin", "remove"] : ["make_admin", "remove"];
    }
    if (myRole === "admin" && target.role === "member") return ["remove"];
    return [];
}

const canManage = (role: CommunityMemberRole | undefined) => role === "owner" || role === "admin";

async function loadCommunity(id: string, myId: string): Promise<Details> {
    const [communityRes, membersRes] = await Promise.all([
        communities.getById(id),
        community_members.getByCommunity(id),
    ]);
    if (communityRes.error) throw communityRes.error;
    if (membersRes.error) throw membersRes.error;
    // A missing community can come back as a row of nulls rather than null.
    if (!communityRes.data?.id) throw new Error("Community not found");

    const members = await Promise.all(
        (membersRes.data ?? []).map(async (m): Promise<Member> => ({
            ...(await toPerson(m.user_id)),
            role: m.role as CommunityMemberRole,
        }))
    );

    // Only owners and admins can see join requests.
    let requests: Person[] = [];
    const myRole = members.find((m) => m.user_id === myId)?.role;
    if (canManage(myRole)) {
        const pendingRes = await community_members.getPendingByCommunity(id);
        if (pendingRes.error) {
            console.error("Failed to load join requests:", pendingRes.error);
        } else {
            requests = await Promise.all((pendingRes.data ?? []).map((p) => toPerson(p.user_id)));
            requests.sort((a, b) => a.display_name.localeCompare(b.display_name));
        }
    }

    return { community: communityRes.data, members: sortMembers(members), requests };
}

function Avatar({ person }: { person: Person }) {
    if (person.avatar_path) {
        return (
            <StorageImage
                bucket="profile-pictures"
                path={person.avatar_path}
                style={styles.memberAvatar}
                contentFit="cover"
            />
        );
    }
    const initial = person.display_name.trim()[0]?.toUpperCase() ?? "?";
    return (
        <View style={[styles.memberAvatar, styles.memberPlaceholder]}>
            <Text style={styles.memberInitial}>{initial}</Text>
        </View>
    );
}

export default function CommunityInfo() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const router = useRouter();
    const { user } = useAuth();
    const { leaveCommunity } = useDatabase();
    const myId = user?.id ?? "";

    const [details, setDetails] = useState<Details | null>(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    // user_ids with an approve/decline/role/remove call in flight
    const [busy, setBusy] = useState<Set<string>>(() => new Set());
    const [sheetFor, setSheetFor] = useState<Member | null>(null);

    useEffect(() => {
        if (!id || !myId) return;
        let active = true;
        loadCommunity(id, myId)
            .then((d) => active && setDetails(d))
            .catch((e) => console.error("Failed to load community:", e))
            .finally(() => active && setLoading(false));
        return () => {
            active = false;
        };
    }, [id, myId]);

    const myRole = details?.members.find((m) => m.user_id === myId)?.role;

    const onRefresh = useCallback(async () => {
        if (!id || !myId) return;
        setRefreshing(true);
        try {
            setDetails(await loadCommunity(id, myId));
        } catch (e) {
            console.error("Failed to refresh community:", e);
            void notify("Couldn't refresh", "Please try again.");
        } finally {
            setRefreshing(false);
        }
    }, [id, myId]);

    const setUserBusy = (userId: string, on: boolean) =>
        setBusy((prev) => {
            const next = new Set(prev);
            if (on) next.add(userId);
            else next.delete(userId);
            return next;
        });

    // Runs one admin call for a user, keeping their buttons disabled meanwhile.
    // Applies `update` to the screen's data only when the call succeeds.
    const runFor = async (
        userId: string,
        call: () => PromiseLike<{ error: unknown }>,
        update: (d: Details) => Details,
        failTitle: string
    ) => {
        if (busy.has(userId)) return;
        setUserBusy(userId, true);
        try {
            const { error } = await call();
            if (error) throw error;
            setDetails((d) => (d ? update(d) : d));
        } catch (e) {
            console.error(`${failTitle}:`, e);
            void notify(failTitle, "Please try again.");
        } finally {
            setUserBusy(userId, false);
        }
    };

    const handleApprove = (person: Person) =>
        runFor(
            person.user_id,
            () => community_members.approve(id, person.user_id),
            (d) => ({
                ...d,
                requests: d.requests.filter((r) => r.user_id !== person.user_id),
                members: d.members.some((m) => m.user_id === person.user_id)
                    ? d.members
                    : sortMembers([...d.members, { ...person, role: "member" }]),
            }),
            "Couldn't approve"
        );

    const handleDecline = (person: Person) =>
        runFor(
            person.user_id,
            () => community_members.decline(id, person.user_id),
            (d) => ({ ...d, requests: d.requests.filter((r) => r.user_id !== person.user_id) }),
            "Couldn't decline"
        );

    const handleMemberAction = async (member: Member, action: MemberAction) => {
        if (!details) return;
        if (action === "remove") {
            // Ask while the sheet is still open: on iOS an alert raised while a
            // modal is closing can be dropped.
            const confirmed = await confirm(
                `Remove ${member.display_name}?`,
                `${member.display_name} will lose access to ${details.community.name}.`,
                { confirmText: "Remove", destructive: true }
            );
            setSheetFor(null);
            if (!confirmed) return;
            await runFor(
                member.user_id,
                () => community_members.remove(id, member.user_id),
                (d) => ({ ...d, members: d.members.filter((m) => m.user_id !== member.user_id) }),
                "Couldn't remove"
            );
            return;
        }
        setSheetFor(null);
        const role: CommunityMemberRole = action === "make_admin" ? "admin" : "member";
        await runFor(
            member.user_id,
            () => community_members.setRole(id, member.user_id, role),
            (d) => ({
                ...d,
                members: sortMembers(
                    d.members.map((m) => (m.user_id === member.user_id ? { ...m, role } : m))
                ),
            }),
            "Couldn't change role"
        );
    };

    const handleLeave = async () => {
        if (!details) return;
        const { community } = details;
        if (myRole === "owner") {
            void notify("You're the owner", "Owners can't leave a community yet.");
            return;
        }
        const confirmed = await confirm(
            "Leave community?",
            `You'll stop seeing messages in ${community.name}.`,
            { confirmText: "Leave", destructive: true }
        );
        if (!confirmed) return;
        try {
            // Goes through the context so the chat list drops this community too.
            await leaveCommunity(community.id);
            router.dismissTo("/chat");
        } catch (e) {
            console.error("Failed to leave community:", e);
            void notify("Couldn't leave", "Please try again.");
        }
    };

    const roleLabel = (role: CommunityMemberRole) =>
        role === "owner" ? "Owner" : role === "admin" ? "Admin" : null;

    if (loading || !details) {
        return (
            <View style={styles.center}>
                <Stack.Screen options={{ title: "Community info" }} />
                {loading ? (
                    <ActivityIndicator size="large" color="#3b1b0d" />
                ) : (
                    <Text style={styles.muted}>Couldn&apos;t load this community.</Text>
                )}
            </View>
        );
    }

    const { community, members, requests } = details;
    const showRequests = canManage(myRole) && requests.length > 0;
    const header = (
        <View>
            <View style={styles.hero}>
                {community.avatar_path ? (
                    <StorageImage
                        bucket="community-images"
                        path={community.avatar_path}
                        style={styles.heroAvatar}
                        contentFit="cover"
                    />
                ) : (
                    <View style={[styles.heroAvatar, styles.heroPlaceholder]}>
                        <Ionicons name="people" size={44} color="#fff" />
                    </View>
                )}
                <Text style={styles.heroName}>{community.name}</Text>
                <Text style={styles.muted}>
                    {members.length} {members.length === 1 ? "member" : "members"}
                </Text>
                {community.description ? (
                    <Text style={styles.description}>{community.description}</Text>
                ) : null}
            </View>
            {showRequests && (
                <View>
                    <Text style={styles.sectionHeader}>Requests to join ({requests.length})</Text>
                    {requests.map((person, index) => {
                        const running = busy.has(person.user_id);
                        return (
                            <View
                                key={person.user_id}
                                testID={`request-${person.user_id}`}
                                style={[
                                    styles.memberRow,
                                    index === 0 && styles.memberFirst,
                                    index === requests.length - 1 && styles.memberLast,
                                ]}
                            >
                                <Avatar person={person} />
                                <Text style={styles.memberName} numberOfLines={1}>
                                    {person.display_name}
                                </Text>
                                <TouchableOpacity
                                    style={[styles.smallButton, styles.declineButton, running && styles.disabled]}
                                    onPress={() => void handleDecline(person)}
                                    disabled={running}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Decline ${person.display_name}`}
                                    accessibilityState={{ disabled: running }}
                                >
                                    <Text style={styles.declineText}>Decline</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.smallButton, styles.approveButton, running && styles.disabled]}
                                    onPress={() => void handleApprove(person)}
                                    disabled={running}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Approve ${person.display_name}`}
                                    accessibilityState={{ disabled: running }}
                                >
                                    <Text style={styles.approveText}>Approve</Text>
                                </TouchableOpacity>
                            </View>
                        );
                    })}
                </View>
            )}
            <Text style={styles.sectionHeader}>Members</Text>
        </View>
    );

    return (
        <View style={styles.container}>
            <Stack.Screen options={{ title: "Community info" }} />
            <FlatList
                testID="community-info-list"
                data={members}
                keyExtractor={(m) => m.user_id}
                ListHeaderComponent={header}
                refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={ORANGE} />
                }
                renderItem={({ item, index }) => {
                    const label = roleLabel(item.role);
                    const actions = allowedActions(myRole, myId, item);
                    const running = busy.has(item.user_id);
                    return (
                        <View
                            testID={`member-${item.user_id}`}
                            style={[
                                styles.memberRow,
                                index === 0 && styles.memberFirst,
                                index === members.length - 1 && styles.memberLast,
                            ]}
                        >
                            <Avatar person={item} />
                            <Text style={styles.memberName}>
                                {item.display_name}
                                {item.user_id === myId ? " (you)" : ""}
                            </Text>
                            {label && (
                                <View style={styles.badge}>
                                    <Text style={styles.badgeText}>{label}</Text>
                                </View>
                            )}
                            {actions.length > 0 && (
                                <TouchableOpacity
                                    style={[styles.moreButton, running && styles.disabled]}
                                    onPress={() => setSheetFor(item)}
                                    disabled={running}
                                    hitSlop={8}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Options for ${item.display_name}`}
                                    accessibilityState={{ disabled: running }}
                                >
                                    <Ionicons name="ellipsis-horizontal" size={20} color={BROWN} />
                                </TouchableOpacity>
                            )}
                        </View>
                    );
                }}
                ListFooterComponent={
                    <TouchableOpacity style={styles.leaveButton} onPress={handleLeave}>
                        <Ionicons name="exit-outline" size={20} color="#b91c1c" />
                        <Text style={styles.leaveText}>Leave community</Text>
                    </TouchableOpacity>
                }
            />
            <Modal
                visible={sheetFor !== null}
                transparent
                animationType="fade"
                onRequestClose={() => setSheetFor(null)}
            >
                <View style={styles.sheetBackdrop}>
                    {/* The backdrop and the card are siblings so their presses never nest. */}
                    <Pressable
                        style={StyleSheet.absoluteFill}
                        onPress={() => setSheetFor(null)}
                        accessibilityRole="button"
                        accessibilityLabel="Close options"
                    />
                    {sheetFor && (
                        <View style={styles.sheetCard}>
                            <Text style={styles.sheetTitle} numberOfLines={1}>
                                {sheetFor.display_name}
                            </Text>
                            {allowedActions(myRole, myId, sheetFor).map((action) => (
                                <TouchableOpacity
                                    key={action}
                                    style={styles.sheetOption}
                                    onPress={() => void handleMemberAction(sheetFor, action)}
                                    accessibilityRole="button"
                                >
                                    <Ionicons
                                        name={
                                            action === "make_admin"
                                                ? "shield-checkmark-outline"
                                                : action === "remove_admin"
                                                    ? "shield-outline"
                                                    : "person-remove-outline"
                                        }
                                        size={20}
                                        color={action === "remove" ? "#b91c1c" : BROWN}
                                    />
                                    <Text
                                        style={[
                                            styles.sheetOptionText,
                                            action === "remove" && styles.sheetDestructive,
                                        ]}
                                    >
                                        {actionLabels[action]}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                            <TouchableOpacity
                                style={[styles.sheetOption, styles.sheetCancel]}
                                onPress={() => setSheetFor(null)}
                                accessibilityRole="button"
                            >
                                <Text style={styles.sheetCancelText}>Cancel</Text>
                            </TouchableOpacity>
                        </View>
                    )}
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: "#f2f2f7" },
    center: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#f2f2f7" },

    hero: { alignItems: "center", paddingTop: 24, paddingBottom: 8, paddingHorizontal: 24 },
    heroAvatar: { width: 110, height: 110, borderRadius: 55, marginBottom: 12 },
    heroName: { fontSize: 24, fontWeight: "700", color: "#111827", marginBottom: 4 },
    heroPlaceholder: { backgroundColor: "#3b1b0d", justifyContent: "center", alignItems: "center" },
    description: { marginTop: 12, fontSize: 15, color: "#374151", textAlign: "center" },
    muted: { color: "#6b7280", fontSize: 14 },

    sectionHeader: {
        fontSize: 13, fontWeight: "700", color: "#6b7280", textTransform: "uppercase",
        paddingHorizontal: 32, paddingTop: 20, paddingBottom: 8,
    },
    memberRow: {
        flexDirection: "row", alignItems: "center", backgroundColor: "#fff",
        paddingVertical: 10, paddingHorizontal: 16, marginHorizontal: 16,
        borderBottomWidth: 1, borderBottomColor: "#e5e7eb",
    },
    memberFirst: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
    memberLast: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12, borderBottomWidth: 0 },

    leaveButton: {
        flexDirection: "row", alignItems: "center", justifyContent: "center",
        marginHorizontal: 16, marginTop: 24, marginBottom: 40, paddingVertical: 14,
        backgroundColor: "#fff", borderRadius: 12,
    },

    memberAvatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
    memberPlaceholder: { backgroundColor: "#e5e7eb", justifyContent: "center", alignItems: "center" },
    memberInitial: { fontSize: 18, fontWeight: "800", color: "#6b7280" },
    memberName: { flex: 1, fontSize: 16, color: "#111827" },

    badge: { backgroundColor: "#f3e8e1", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
    badgeText: { fontSize: 12, fontWeight: "700", color: "#3b1b0d" },
    leaveText: { marginLeft: 6, fontSize: 16, fontWeight: "600", color: "#b91c1c" },

    smallButton: { borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, marginLeft: 8 },
    declineButton: { backgroundColor: CREAM },
    declineText: { fontSize: 14, fontWeight: "700", color: BROWN },
    approveButton: { backgroundColor: ORANGE },
    approveText: { fontSize: 14, fontWeight: "700", color: "#fff" },
    disabled: { opacity: 0.5 },

    moreButton: { marginLeft: 8, padding: 6, borderRadius: 14, backgroundColor: CREAM },

    sheetBackdrop: {
        flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.35)", padding: 16,
    },
    sheetCard: { backgroundColor: "#fff", borderRadius: 16, paddingVertical: 8, marginBottom: 24 },
    sheetTitle: {
        fontSize: 14, fontWeight: "700", color: "#7c5f52", textAlign: "center",
        paddingVertical: 10, paddingHorizontal: 16,
    },
    sheetOption: {
        flexDirection: "row", alignItems: "center", paddingVertical: 14, paddingHorizontal: 20,
        borderTopWidth: 1, borderTopColor: "#f3e8e1",
    },
    sheetOptionText: { marginLeft: 12, fontSize: 16, fontWeight: "600", color: BROWN },
    sheetDestructive: { color: "#b91c1c" },
    sheetCancel: { justifyContent: "center", backgroundColor: CREAM, marginTop: 4, marginHorizontal: 12, borderRadius: 12, borderTopWidth: 0 },
    sheetCancelText: { fontSize: 16, fontWeight: "700", color: BROWN },
});