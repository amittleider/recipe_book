import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, AppState, StyleSheet, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { AuthScreen } from './src/screens/AuthScreen'
import { FolderScreen } from './src/screens/FolderScreen'
import { SyncScreen } from './src/screens/SyncScreen'
import { RecipeListScreen } from './src/screens/RecipeListScreen'
import { RecipeDetailScreen } from './src/screens/RecipeDetailScreen'
import { EditorScreen } from './src/screens/EditorScreen'
import { ImportScreen } from './src/screens/ImportScreen'
import { restoreAuthSession, signOut, type AuthUser } from './src/auth/googleAuth'
import { AuthError } from './src/api/drive'
import { hydrate, reset, sync } from './src/data/recipeStore'
import { flushUploads, resetMedia } from './src/data/mediaStore'
import { clearRootFolder, getRootFolder, setRootFolder } from './src/storage/keychain'
import type { RecipeDocument } from './src/lib/recipeDocument'
import type { DriveFolder } from './src/types'
import { useScreenWake } from './src/lib/screenWake'
import { colors } from './src/theme'

type Screen = 'loading' | 'auth' | 'folder' | 'sync' | 'list' | 'detail' | 'editor' | 'import'

/** Screens that render from cache and can revalidate quietly behind the user. */
const CACHED_SCREENS: Screen[] = ['list', 'detail', 'editor']

export default function App() {
  // A cookbook is read with floury hands and then put down for ten minutes
  // while something browns, so the screen outlasts the step rather than the
  // phone's own idle timer.
  const noteActivity = useScreenWake()
  const [screen, setScreen] = useState<Screen>('loading')
  const [user, setUser] = useState<AuthUser | null>(null)
  const [rootFolder, setRootFolderState] = useState<DriveFolder | null>(null)
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null)
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null)
  // A recipe read off a web page, waiting to seed the editor. Import never
  // writes to Drive itself; it stops at a filled-in form the cook approves.
  const [importedDocument, setImportedDocument] = useState<RecipeDocument | null>(null)
  const [importedUrl, setImportedUrl] = useState('')
  // Set when the cook chose "Photographier" rather than "Importer": the import
  // screen opens the camera straight away instead of making them find the
  // button again.
  const [scanOnOpen, setScanOnOpen] = useState(false)
  // The list screen unmounts whenever a recipe is opened, and both the filter
  // and the search are views the cook comes back to: reading a shelf of results
  // means opening several of them in turn, and retyping « Thanksgiving » after
  // each one is work the cookbook should not ask for. Both are therefore
  // cleared by hand and never by navigating.
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [query, setQuery] = useState('')
  // Where the cook had scrolled to, for the same reason. A ref rather than
  // state: this moves with the finger, and re-rendering the whole app on every
  // scroll event to remember a number nothing renders would be absurd.
  const listOffset = useRef(0)

  const handleSessionExpired = useCallback(() => {
    setUser(null)
    setScreen('auth')
  }, [])

  /** Loading the cache is synchronous, so a warm launch lands straight on the list. */
  const openFolder = useCallback((folder: DriveFolder) => {
    // All three describe one folder's recipes, so a different cookbook starts
    // unfiltered and at the top.
    setSelectedTags([])
    setQuery('')
    listOffset.current = 0
    setScreen(hydrate(folder.id) ? 'list' : 'sync')
  }, [])

  useEffect(() => {
    let mounted = true
    Promise.all([restoreAuthSession(), getRootFolder()])
      .then(([restoredUser, savedFolder]) => {
        if (!mounted) return
        setUser(restoredUser)
        setRootFolderState(savedFolder)
        if (!restoredUser) return setScreen('auth')
        if (!savedFolder) return setScreen('folder')
        openFolder(savedFolder)
      })
      .catch(() => mounted && setScreen('auth'))
    return () => {
      mounted = false
    }
  }, [openFolder])

  // Revalidate when the cookbook is on screen and whenever the app comes back to
  // the foreground, so a recipe another device edited shows up on its own. The
  // store throttles and de-duplicates these calls.
  const revalidating = !!rootFolder && CACHED_SCREENS.includes(screen)
  useEffect(() => {
    if (!revalidating) return
    const revalidate = () => {
      // A photo taken with no signal is waiting on exactly this moment, so the
      // queue is drained wherever the app already checks back in with Drive.
      flushUploads()
      sync().catch((caught: unknown) => {
        if (caught instanceof AuthError) handleSessionExpired()
      })
    }
    revalidate()
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') revalidate()
    })
    return () => subscription.remove()
  }, [revalidating, rootFolder?.id, handleSessionExpired])

  async function handleFolder(folder: DriveFolder) {
    await setRootFolder(folder)
    setRootFolderState(folder)
    openFolder(folder)
  }

  async function handleSignOut() {
    reset()
    resetMedia()
    await Promise.all([signOut(), clearRootFolder()])
    setUser(null)
    setRootFolderState(null)
    setSelectedTags([])
    setQuery('')
    listOffset.current = 0
    setScreen('auth')
  }

  return (
    <View
      style={styles.app}
      // Every touch in the app passes through the root's capture phase on its
      // way down to whatever handles it, which is the one place that sees the
      // cook still cooking. Reporting it and declining the responder leaves
      // the gesture entirely untouched.
      onStartShouldSetResponderCapture={() => {
        noteActivity()
        return false
      }}
    >
      <StatusBar style="dark" />
      {screen === 'loading' && <ActivityIndicator style={styles.loader} />}
      {screen === 'auth' && (
        <AuthScreen
          onSignedIn={(signedInUser) => {
            setUser(signedInUser)
            if (rootFolder) openFolder(rootFolder)
            else setScreen('folder')
          }}
        />
      )}
      {screen === 'folder' && (
        <FolderScreen onPicked={handleFolder} onSignOut={handleSignOut} />
      )}
      {screen === 'sync' && rootFolder && (
        <SyncScreen
          folderName={rootFolder.name}
          onReady={() => setScreen('list')}
          onChangeFolder={() => setScreen('folder')}
          onAuthError={handleSessionExpired}
        />
      )}
      {screen === 'list' && rootFolder && (
        <RecipeListScreen
          user={user}
          selectedTags={selectedTags}
          onSelectedTags={setSelectedTags}
          query={query}
          onQuery={setQuery}
          initialScrollOffset={listOffset.current}
          onScrollOffset={(offset) => {
            listOffset.current = offset
          }}
          onOpen={(recipe) => {
            setCurrentFolderId(recipe.folderId)
            setScreen('detail')
          }}
          onNew={() => {
            setEditingFolderId(null)
            setImportedDocument(null)
            setScreen('editor')
          }}
          // A fresh import starts from an empty field; the remembered link is
          // only for stepping back out of the editor.
          onImport={() => {
            setImportedUrl('')
            setScanOnOpen(false)
            setScreen('import')
          }}
          onScan={() => {
            setImportedUrl('')
            setScanOnOpen(true)
            setScreen('import')
          }}
          onSignOut={handleSignOut}
          onAuthError={handleSessionExpired}
        />
      )}
      {screen === 'detail' && currentFolderId && (
        <RecipeDetailScreen
          folderId={currentFolderId}
          onBack={() => setScreen('list')}
          onEdit={(folderId) => {
            setEditingFolderId(folderId)
            setImportedDocument(null)
            setScreen('editor')
          }}
          onAuthError={handleSessionExpired}
        />
      )}
      {screen === 'import' && rootFolder && (
        <ImportScreen
          initialUrl={importedUrl}
          scanOnOpen={scanOnOpen}
          onCancel={() => setScreen('list')}
          onImported={(document, url) => {
            setEditingFolderId(null)
            setImportedDocument(document)
            setImportedUrl(url)
            // Backing out of the editor should land on the import screen at
            // rest, not reopen the camera.
            setScanOnOpen(false)
            setScreen('editor')
          }}
        />
      )}
      {screen === 'editor' && rootFolder && (
        <EditorScreen
          folderId={editingFolderId}
          initialDocument={importedDocument}
          // Backing out of an imported recipe returns to the link field rather
          // than the cookbook, so a wrong paste costs one tap to correct.
          onCancel={() => setScreen(editingFolderId ? 'detail' : importedDocument ? 'import' : 'list')}
          onSaved={(recipe) => {
            setCurrentFolderId(recipe.folderId)
            setImportedDocument(null)
            setImportedUrl('')
            setScreen('detail')
          }}
          // The detail screen behind the editor now has nothing to show, so a
          // delete lands back on the cookbook rather than an empty recipe.
          onDeleted={() => {
            setCurrentFolderId(null)
            setEditingFolderId(null)
            setImportedDocument(null)
            setScreen('list')
          }}
          onAuthError={handleSessionExpired}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.background },
  loader: { flex: 1 },
} as const)
