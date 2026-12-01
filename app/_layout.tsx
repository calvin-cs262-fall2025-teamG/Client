import { Stack } from "expo-router";
import { AuthProvider } from "../context/AuthContext";
import { BookmarksProvider } from "../context/BookmarksContext";
import { DatabaseProvider } from "../context/DatabaseContext";
// Added comment

export default function RootLayout() {
  return (
    <AuthProvider>
      <DatabaseProvider>
        <BookmarksProvider>
          <Stack>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)" options={{ headerShown: false }} />
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="bookmark" options={{ headerShown: false }} />
            <Stack.Screen name="edit-item" options={{ headerShown: false }} />
            <Stack.Screen name="edit-profile" options={{ headerShown: false }} />
            <Stack.Screen name="create-community" options={{ headerShown: false }} />
            {/* No back gesture: the new password should be set before leaving. */}
            <Stack.Screen
              name="auth/reset-password"
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen name="item/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="chat-thread" options={{ headerShown: false }} />
            <Stack.Screen name="requests" options={{ headerShown: false }} />
            <Stack.Screen name="request/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="HelpDetails" options={{ headerShown: false }} />
            <Stack.Screen name="HelpList" options={{ headerShown: false }} />
          </Stack>
        </BookmarksProvider>
      </DatabaseProvider>
    </AuthProvider>
  );
}
