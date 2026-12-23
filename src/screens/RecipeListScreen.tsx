import { memo, useCallback, useMemo, useState } from 'react'
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native'
import { AuthError } from '../api/drive'
import { deleteRecipe, sync, useAllTags, useRecipeStore } from '../data/recipeStore'
import type { AuthUser } from '../auth/googleAuth'
import { Button, ErrorBanner, Header, Screen } from '../components/ui'
import { MediaThumb } from '../components/MediaThumb'
import { SwipeableRow } from '../components/SwipeableRow'
import { TagFilterPanel } from '../components/TagFilterPanel'
import { hasTag, removeTag, tagKey } from '../lib/tags'
import { buildSearchIndex, searchRecipes } from '../search/recipeSearch'
import { colors, fonts } from '../theme'
import type { RecipeSummary } from '../types'

type Props = {
  user: AuthUser | null
  /** Both lifted to the router: they outlive this screen, which unmounts on every open recipe. */
  selectedTags: string[]
  onSelectedTags: (tags: string[]) => void
  query: string
  onQuery: (query: string) => void
  onOpen: (recipe: RecipeSummary) => void
  onNew: () => void
  onImport: () => void
  onScan: () => void
  onSignOut: () => void
  onAuthError: () => void
}

type RowProps = {
  recipe: RecipeSummary
  /** The ingredient that matched, when the search found one rather than the title. */
  ingredient: string
  open: boolean
  deleting: boolean
  onOpen: (recipe: RecipeSummary) => void
  onOpenChange: (folderId: string, open: boolean) => void
  onDelete: (recipe: RecipeSummary) => void
}

/**
 * Memoised so opening one row's action does not re-render the whole cookbook,
 * and so each row's gesture callbacks stay stable between renders.
 */
const RecipeRow = memo(function RecipeRow({
  recipe,
  ingredient,
  open,
  deleting,
  onOpen,
  onOpenChange,
  onDelete,
}: RowProps) {
  const handleOpenChange = useCallback(
    (next: boolean) => onOpenChange(recipe.folderId, next),
    [onOpenChange, recipe.folderId],
  )
  const handleDelete = useCallback(() => onDelete(recipe), [onDelete, recipe])
  // While the trash is showing, a tap on the card puts it away rather than
  // opening a recipe the cook was about to delete.
  const handlePress = useCallback(
    () => (open ? onOpenChange(recipe.folderId, false) : onOpen(recipe)),
    [onOpen, onOpenChange, open, recipe],
  )
  // The cover is simply the first photo, which is what makes reordering in the
  // editor the way a cook chooses it. Only its tile is ever fetched here: the
  // row still paints from the manifest alone, and a thumbnail is a few tens of
  // kilobytes rather than a full photo per recipe.
  const cover = recipe.media?.[0]

  return (
    <SwipeableRow
      open={open}
      onOpenChange={handleOpenChange}
      onDelete={handleDelete}
      busy={deleting}
      deleteLabel={`Supprimer ${recipe.title}`}
    >
      <Pressable
        style={({ pressed }) => [styles.card, pressed ? styles.pressed : undefined]}
        onPress={handlePress}
      >
        {!!cover && (
          <MediaThumb folderId={recipe.folderId} entry={cover} style={styles.cover} radius={8} />
        )}
        <View style={styles.cardText}>
          <Text style={styles.recipeName}>{recipe.title}</Text>
          {!!recipe.time && <Text style={styles.meta}>⏱ {recipe.time}</Text>}
          {/*
            A recipe found by one of its ingredients says which one, in place of
            its tags: searching across two languages means the word that matched
            may be one the cook neither typed nor can see on the row, and « Tian
            provençal » appearing under "zucchini" reads as a bug until the row
            shows the courgettes. Tags are not why this row is here, so they give
            up their line rather than making every row taller.
          */}
          {ingredient ? (
            <Text style={styles.matched} numberOfLines={1}>
              {ingredient}
            </Text>
          ) : (
            !!recipe.tags?.length && (
              <Text style={styles.tags} numberOfLines={1}>
                {recipe.tags.join(' · ')}
              </Text>
            )
          )}
        </View>
      </Pressable>
    </SwipeableRow>
  )
})

export function RecipeListScreen({
  user,
  selectedTags,
  onSelectedTags,
  query,
  onQuery,
  onOpen,
  onNew,
  onImport,
  onScan,
  onSignOut,
  onAuthError,
}: Props) {
  const { recipes, syncing, error } = useRecipeStore()
  const allTags = useAllTags()
  const [refreshing, setRefreshing] = useState(false)
  // Coming back from a recipe reopens the panel, so an active filter is never
  // invisible; opening it by hand is otherwise the cook's choice.
  const [filtersOpen, setFiltersOpen] = useState(() => selectedTags.length > 0)
  const [openFolderId, setOpenFolderId] = useState<string | null>(null)
  const [deletingFolderId, setDeletingFolderId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState('')

  // The list is always rendered from cache; refreshing only revalidates.
  const refresh = useCallback(async () => {
    setRefreshing(true)
    try {
      await sync({ force: true })
    } catch (caught) {
      if (caught instanceof AuthError) onAuthError()
    } finally {
      setRefreshing(false)
    }
  }, [onAuthError])

  const remove = useCallback(
    async (recipe: RecipeSummary) => {
      setDeletingFolderId(recipe.folderId)
      setDeleteError('')
      try {
        await deleteRecipe(recipe.folderId)
        setOpenFolderId(null)
      } catch (caught) {
        if (caught instanceof AuthError) return onAuthError()
        setDeleteError(caught instanceof Error ? caught.message : 'Suppression impossible')
      } finally {
        setDeletingFolderId(null)
      }
    },
    [onAuthError],
  )

  // The folder is shared, so a mis-swipe would take the recipe away from
  // everyone. One confirmation before that happens.
  const confirmDelete = useCallback(
    (recipe: RecipeSummary) => {
      Alert.alert(
        'Supprimer la recette ?',
        `« ${recipe.title} » sera déplacée vers la corbeille de Google Drive.`,
        [
          { text: 'Annuler', style: 'cancel' },
          { text: 'Supprimer', style: 'destructive', onPress: () => void remove(recipe) },
        ],
      )
    },
    [remove],
  )

  // Adding a recipe now has three ways in. The choice lives behind the existing
  // button rather than more of them in the header, which has room for one.
  // Photographing is listed in its own right rather than hidden inside the
  // import screen: a cook holding a cookbook is not looking for a link field.
  const chooseHowToAdd = useCallback(() => {
    Alert.alert('Ajouter une recette', undefined, [
      { text: 'Partir de zéro', onPress: onNew },
      { text: 'Scanner une recette', onPress: onScan },
      { text: 'Importer depuis un lien', onPress: onImport },
      { text: 'Annuler', style: 'cancel' },
    ])
  }, [onNew, onImport, onScan])

  const handleOpenChange = useCallback((folderId: string, open: boolean) => {
    setOpenFolderId(open ? folderId : null)
  }, [])

  const closeOpenRow = useCallback(() => setOpenFolderId(null), [])

  const toggleTag = useCallback(
    (tag: string) => {
      onSelectedTags(hasTag(selectedTags, tag) ? removeTag(selectedTags, tag) : [...selectedTags, tag])
    },
    [onSelectedTags, selectedTags],
  )

  const clearTags = useCallback(() => onSelectedTags([]), [onSelectedTags])

  const clearQuery = useCallback(() => onQuery(''), [onQuery])

  // Untagging the last recipe carrying a tag takes its chip away, which would
  // otherwise strand a selection with nothing left to unselect it with.
  const active = useMemo(
    () => selectedTags.filter((tag) => hasTag(allTags, tag)),
    [allTags, selectedTags],
  )

  // Folding every title, tag and ingredient in the cookbook is cheap, but not
  // cheap enough to do between two letters — so it is done once per change to
  // the recipes themselves, and every keystroke only reads it.
  const index = useMemo(() => buildSearchIndex(recipes), [recipes])

  const filtered = useMemo(() => {
    // Matched on the folded key rather than the text as written, in both
    // languages: the field offers the cook no accents and no corrections, so
    // « Poêlée » has to be reachable by typing "poelee" and « Poulet » by
    // typing "chicken".
    const hits = searchRecipes(index, query)
    const wanted = active.map(tagKey)
    if (!wanted.length) return hits
    return hits.filter((hit) => {
      // Every selected tag has to be present: each one narrows the shelf further.
      const owned = new Set((hit.recipe.tags ?? []).map(tagKey))
      return wanted.every((key) => owned.has(key))
    })
  }, [active, index, query])

  return (
    <Screen>
      <Header
        title="Nos Recettes"
        left={
          <Button
            variant="secondary"
            style={styles.filterButton}
            onPress={() => setFiltersOpen((open) => !open)}
          >
            {active.length ? `Filtre · ${active.length}` : 'Filtre'}
          </Button>
        }
        right={<Button onPress={chooseHowToAdd}>+ Nouvelle</Button>}
      />
      <View style={styles.content}>
        {/*
          Correction is off on purpose: this field holds a key the titles are
          looked up by, not prose. iOS commits a pending correction when the
          field gives up focus — on the keyboard's own search key as much as on
          a tap — which would rewrite the query out from under the results the
          cook is reading. Accents are folded in `filtered`, so nothing is lost
          by the keyboard no longer suggesting them.
        */}
        <View style={styles.searchRow}>
          <TextInput
            style={styles.search}
            value={query}
            onChangeText={onQuery}
            placeholder="Rechercher…"
            placeholderTextColor={colors.muted}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            spellCheck={false}
          />
          {/*
            Our own cross rather than `clearButtonMode`: iOS only shows that one
            while the field has focus, and a search that survives an opened
            recipe comes back to a field nobody is typing in. This is the only
            thing that empties the search, so it has to be visible whenever
            there is a search to empty.
          */}
          {!!query && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Effacer la recherche"
              hitSlop={10}
              onPress={clearQuery}
              style={({ pressed }) => [styles.clearSearch, pressed ? styles.pressedGlyph : undefined]}
            >
              <Text style={styles.clearSearchGlyph}>✕</Text>
            </Pressable>
          )}
        </View>
        {filtersOpen && (
          <TagFilterPanel tags={allTags} selected={active} onToggle={toggleTag} onClear={clearTags} />
        )}
        <ErrorBanner message={deleteError || error} />
        <FlatList
          data={filtered}
          keyExtractor={(hit) => hit.recipe.folderId}
          contentContainerStyle={styles.list}
          // Without this a list captures the first tap to put the keyboard
          // away and never passes it on, so searching and then touching a
          // result took two taps. A row that handles the tap now gets it on
          // the first one; a tap on empty space still dismisses.
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
          onScrollBeginDrag={closeOpenRow}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {!recipes.length
                ? 'Aucune recette. Touchez « + Nouvelle ».'
                : active.length
                  ? 'Aucune recette avec ces filtres.'
                  : 'Aucun résultat.'}
            </Text>
          }
          renderItem={({ item }) => (
            <RecipeRow
              recipe={item.recipe}
              ingredient={item.ingredient}
              open={openFolderId === item.recipe.folderId}
              deleting={deletingFolderId === item.recipe.folderId}
              onOpen={onOpen}
              onOpenChange={handleOpenChange}
              onDelete={confirmDelete}
            />
          )}
          ListFooterComponent={
            <View style={styles.footer}>
              {syncing && !refreshing && <Text style={styles.syncing}>Mise à jour…</Text>}
              {!!user?.email && <Text style={styles.account}>{user.email}</Text>}
              <Button variant="link" onPress={onSignOut}>Se déconnecter</Button>
            </View>
          }
        />
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { flex: 1, padding: 20 },
  searchRow: { justifyContent: 'center', marginBottom: 16 },
  // Room on the right for the cross, so a long query never slides under it.
  search: { minHeight: 46, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingLeft: 14, paddingRight: 44, fontSize: 16, color: colors.text },
  clearSearch: { position: 'absolute', top: 0, bottom: 0, right: 0, width: 44, alignItems: 'center', justifyContent: 'center' },
  clearSearchGlyph: { color: colors.muted, fontSize: 16 },
  list: { gap: 12, paddingBottom: 30, flexGrow: 1 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14 },
  cardText: { flex: 1 },
  cover: { width: 64, height: 64 },
  recipeName: { fontFamily: fonts.serif, fontSize: 21, color: colors.text, marginBottom: 5 },
  meta: { color: colors.muted, fontSize: 14 },
  tags: { color: colors.muted, fontSize: 13, marginTop: 4 },
  matched: { color: colors.muted, fontSize: 13, marginTop: 4, fontStyle: 'italic' },
  // The header's side slots are a fixed 96pt, which the button's usual 16pt of
  // horizontal padding does not leave enough of for a label plus a count.
  filterButton: { paddingHorizontal: 10 },
  pressed: { backgroundColor: colors.surfacePressed },
  pressedGlyph: { opacity: 0.5 },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: 48 },
  footer: { alignItems: 'center', paddingTop: 24 },
  account: { color: colors.muted, fontSize: 12 },
  syncing: { color: colors.muted, fontSize: 12, paddingBottom: 8 },
} as const)
