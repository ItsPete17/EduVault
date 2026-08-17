import { Filter, Grid2X2, List, Search, SlidersHorizontal, X } from 'lucide-react'
import { useMemo, useState } from 'react'

import { ResourceCard } from '@/components/resource-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { categories, mockResources, subjects } from '@/data/mock-resources'
import { cn } from '@/lib/utils'

type SortOption = 'newest' | 'popular' | 'title'

const selectClassName = 'h-10 rounded-lg border border-input bg-card px-3 text-sm text-foreground shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15'

export function LibraryPage() {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [subject, setSubject] = useState('all')
  const [fileType, setFileType] = useState('all')
  const [sort, setSort] = useState<SortOption>('newest')
  const [view, setView] = useState<'grid' | 'list'>('grid')

  const resources = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    const filtered = mockResources.filter((resource) => {
      const matchesQuery = !normalizedQuery || [resource.title, resource.description, resource.subject, resource.uploader]
        .some((value) => value.toLowerCase().includes(normalizedQuery))
      return matchesQuery
        && (category === 'all' || resource.category === category)
        && (subject === 'all' || resource.subject === subject)
        && (fileType === 'all' || resource.fileType === fileType)
    })

    return [...filtered].sort((a, b) => {
      if (sort === 'popular') return b.downloads - a.downloads
      if (sort === 'title') return a.title.localeCompare(b.title)
      return b.id - a.id
    })
  }, [category, fileType, query, sort, subject])

  const hasFilters = Boolean(query || category !== 'all' || subject !== 'all' || fileType !== 'all')
  const clearFilters = () => {
    setQuery('')
    setCategory('all')
    setSubject('all')
    setFileType('all')
  }

  return (
    <div>
      <section className="rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-7">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Approved collection</p>
            <h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-card-foreground sm:text-3xl">Find the material you need.</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Search a curated preview of lecture notes, slides, assignments, references, and lab materials.</p>
          </div>
          <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
            <span className="size-2 rounded-full bg-success" /> Updated weekly
          </div>
        </div>

        <div className="relative mt-6">
          <label htmlFor="library-search" className="sr-only">Search learning resources</label>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            id="library-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by title, subject, lecturer, or keyword..."
            className="h-13 rounded-xl pl-12 pr-10 text-[15px]"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} className="absolute right-3 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Clear search">
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_0.7fr_0.75fr_auto]">
          <label className="sr-only" htmlFor="category-filter">Filter by category</label>
          <select id="category-filter" className={selectClassName} value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="all">All categories</option>
            {categories.map((item) => <option key={item}>{item}</option>)}
          </select>
          <label className="sr-only" htmlFor="subject-filter">Filter by subject</label>
          <select id="subject-filter" className={selectClassName} value={subject} onChange={(event) => setSubject(event.target.value)}>
            <option value="all">All subjects</option>
            {subjects.map((item) => <option key={item}>{item}</option>)}
          </select>
          <label className="sr-only" htmlFor="file-filter">Filter by file type</label>
          <select id="file-filter" className={selectClassName} value={fileType} onChange={(event) => setFileType(event.target.value)}>
            <option value="all">All file types</option>
            {['PDF', 'DOCX', 'PPTX', 'MP4', 'ZIP'].map((item) => <option key={item}>{item}</option>)}
          </select>
          <label className="sr-only" htmlFor="sort-resources">Sort resources</label>
          <select id="sort-resources" className={selectClassName} value={sort} onChange={(event) => setSort(event.target.value as SortOption)}>
            <option value="newest">Newest first</option>
            <option value="popular">Most downloaded</option>
            <option value="title">Title A–Z</option>
          </select>
          <Button variant="secondary" onClick={clearFilters} disabled={!hasFilters} className="justify-center xl:px-3" title="Clear all filters">
            <SlidersHorizontal aria-hidden="true" /><span className="xl:hidden 2xl:inline">Reset</span>
          </Button>
        </div>
      </section>

      <div className="mt-6 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-foreground">{resources.length} {resources.length === 1 ? 'resource' : 'resources'}</p>
          <p className="mt-0.5 hidden text-xs text-muted-foreground sm:block">Showing approved sample materials for Phase 1</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex"><Filter className="size-3.5" aria-hidden="true" /> View</span>
          <div className="flex rounded-lg border border-border bg-card p-1 shadow-sm">
            <button type="button" onClick={() => setView('grid')} className={cn('grid size-8 place-items-center rounded-md transition', view === 'grid' ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:text-foreground')} aria-label="Grid view" aria-pressed={view === 'grid'}><Grid2X2 className="size-4" aria-hidden="true" /></button>
            <button type="button" onClick={() => setView('list')} className={cn('grid size-8 place-items-center rounded-md transition', view === 'list' ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:text-foreground')} aria-label="List view" aria-pressed={view === 'list'}><List className="size-4" aria-hidden="true" /></button>
          </div>
        </div>
      </div>

      {resources.length > 0 ? (
        <div className={cn('mt-4', view === 'grid' ? 'grid gap-4 sm:grid-cols-2 2xl:grid-cols-3' : 'space-y-3')}>
          {resources.map((resource) => <ResourceCard key={resource.id} resource={resource} view={view} />)}
        </div>
      ) : (
        <div className="mt-4 flex min-h-80 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 text-center">
          <span className="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground"><Search className="size-5" aria-hidden="true" /></span>
          <h2 className="mt-4 text-base font-semibold text-card-foreground">No resources found</h2>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">Try a broader keyword or remove one of your filters.</p>
          <Button variant="secondary" className="mt-5" onClick={clearFilters}>Clear filters</Button>
        </div>
      )}
    </div>
  )
}

