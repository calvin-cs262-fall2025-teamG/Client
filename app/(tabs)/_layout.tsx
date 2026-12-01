import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import type { ColorValue } from "react-native";
import { BookmarksProvider } from "../../context/BookmarksContext";

const TAB_TINT = "#3b1b0d";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

export default function TabLayout() {
  const icon = (
    focused: boolean,
    active: IoniconName,
    inactive: IoniconName,
    color: ColorValue,
  ) => (
    <Ionicons
      name={focused ? active : inactive}
      size={24}
      // The tab bar always passes a string; the fallback only satisfies the wider ColorValue type.
      color={typeof color === "string" ? color : TAB_TINT}
    />
  );

  return (
    <BookmarksProvider>
      <Tabs
        screenOptions={{
          headerStyle: { backgroundColor: "white" },
          headerTintColor: "#3b1b0d",
          headerBackButtonDisplayMode: "minimal",
          headerTitleStyle: { fontWeight: "bold", fontSize: 22 },
          tabBarActiveTintColor: TAB_TINT,
          tabBarInactiveTintColor: TAB_TINT,
          tabBarStyle: { backgroundColor: "white" },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            headerShown: false,
            title: "Home",
            tabBarIcon: ({ color, focused }) =>
              icon(focused, "home", "home-outline", color),
          }}
        />

        <Tabs.Screen
          name="search"
          options={{
            headerShown: false,
            title: "Discover",
            tabBarIcon: ({ color, focused }) =>
              icon(focused, "compass", "compass-outline", color),
          }}
        />

        <Tabs.Screen
          name="list"
          options={{
            headerShown: false,
            title: "List",
            tabBarIcon: ({ color, focused }) =>
              icon(focused, "add-circle", "add-circle-outline", color),
          }}
        />

        <Tabs.Screen
          name="chat"
          options={{
            title: "Chats",
            tabBarIcon: ({ color, focused }) =>
              icon(focused, "chatbubble", "chatbubble-outline", color),
          }}
        />

        <Tabs.Screen
          name="profile"
          options={{
            headerShown: false,
            title: "Profile",
            tabBarIcon: ({ color, focused }) =>
              icon(focused, "person-circle", "person-circle-outline", color),
          }}
        />
      </Tabs>
    </BookmarksProvider>
  );
}
