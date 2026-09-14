import { Injectable } from '@nestjs/common';
import { Database, Prisma, Transaction } from '../database/database.module';
import { categories, subjects } from '../generated/prisma/client';
import { conflict, notFound } from '../common/errors';
import { CategoryCreate, CategoryUpdate, SubjectCreate, SubjectUpdate } from './catalog.schemas';

export function slugify(value: string): string {
  // Match reference ASCII transliteration; NUL is the lower ASCII boundary.
  // oxlint-disable-next-line no-control-regex
  const slug = value.normalize('NFKD').replace(/[^\x00-\x7F]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (slug.length < 2) throw conflict('Category name must produce a meaningful slug');
  return slug.slice(0, 120).replace(/-+$/, '');
}
const duplicateCategory = 'A category with this name or slug already exists';
const duplicateSubject = 'A subject with this name or code already exists';
const categoryInUse = 'This category cannot be deleted because resources currently use it';
const subjectInUse = 'This subject cannot be deleted because resources currently use it';

@Injectable()
export class CatalogService {
  constructor(private readonly database: Database) {}
  categories(): Promise<categories[]> { return this.database.$queryRaw`SELECT * FROM categories ORDER BY lower(name)`; }
  subjects(): Promise<subjects[]> { return this.database.$queryRaw`SELECT * FROM subjects ORDER BY lower(name)`; }
  async category(id: number) {
    const row = await this.database.categories.findUnique({ where: { id } });
    if (!row) throw notFound('Category not found');
    return row;
  }
  async subject(id: number) {
    const row = await this.database.subjects.findUnique({ where: { id } });
    if (!row) throw notFound('Subject not found');
    return row;
  }
  private async categoryUnique(tx: Transaction, name: string, slug: string, exclude = 0): Promise<void> {
    const rows = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM categories WHERE id <> ${exclude} AND (lower(name)=${name.toLowerCase()} OR slug=${slug}) LIMIT 1`;
    if (rows.length) throw conflict(duplicateCategory);
  }
  private async subjectUnique(tx: Transaction, name: string, code: string, exclude = 0): Promise<void> {
    const rows = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM subjects WHERE id <> ${exclude} AND (lower(name)=${name.toLowerCase()} OR upper(code)=${code.toUpperCase()}) LIMIT 1`;
    if (rows.length) throw conflict(duplicateSubject);
  }
  private async persist<T>(operation: (tx: Transaction) => Promise<T>, message: string): Promise<T> {
    try { return await this.database.$transaction(operation); }
    catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2003'].includes(error.code)) throw conflict(message);
      throw error;
    }
  }
  createCategory(data: CategoryCreate) {
    const slug = data.slug ?? slugify(data.name);
    return this.persist(async tx => {
      await this.categoryUnique(tx, data.name, slug);
      return tx.categories.create({ data: { name: data.name, slug, description: data.description } });
    }, duplicateCategory);
  }
  async updateCategory(id: number, data: CategoryUpdate) {
    const current = await this.category(id);
    const name = data.name ?? current.name;
    const slug = data.slug ?? (data.name !== undefined ? slugify(name) : current.slug);
    return this.persist(async tx => {
      await this.categoryUnique(tx, name, slug, id);
      return tx.categories.update({ where: { id }, data: { name, slug, description: data.description } });
    }, duplicateCategory);
  }
  async deleteCategory(id: number): Promise<void> {
    await this.category(id);
    await this.persist(async tx => { await tx.categories.delete({ where: { id } }); }, categoryInUse);
  }
  createSubject(data: SubjectCreate) {
    return this.persist(async tx => {
      await this.subjectUnique(tx, data.name, data.code);
      return tx.subjects.create({ data });
    }, duplicateSubject);
  }
  async updateSubject(id: number, data: SubjectUpdate) {
    const current = await this.subject(id);
    const name = data.name ?? current.name;
    const code = data.code ?? current.code;
    return this.persist(async tx => {
      await this.subjectUnique(tx, name, code, id);
      return tx.subjects.update({ where: { id }, data: { name, code, description: data.description } });
    }, duplicateSubject);
  }
  async deleteSubject(id: number): Promise<void> {
    await this.subject(id);
    await this.persist(async tx => { await tx.subjects.delete({ where: { id } }); }, subjectInUse);
  }
}
