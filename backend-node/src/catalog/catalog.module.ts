import { ResponseContract } from '../common/response-contract';
import * as Read from '../contracts/read-models';
import { Body, Controller, Delete, Get, HttpCode, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public, Roles } from '../auth/auth.guard';
import { BodyContract, idPipe, SchemaPipe } from '../common/validation';
import { CatalogService } from './catalog.service';
import { categoryCreate, CategoryCreate, categoryUpdate, CategoryUpdate, subjectCreate, SubjectCreate, subjectUpdate, SubjectUpdate } from './catalog.schemas';

@ApiTags('Categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly catalog: CatalogService) {}
  @ResponseContract(Read.CategoryRead.array(), 200)
  @Get() @Public() list() { return this.catalog.categories(); }
  @ResponseContract(Read.CategoryRead, 200)
  @Get(':category_id') @Public() get(@Param('category_id', idPipe) id: number) { return this.catalog.category(id); }
  @ResponseContract(Read.CategoryRead, 201)
  @Post() @Roles('admin') @BodyContract(categoryCreate)
  create(@Body(new SchemaPipe(categoryCreate)) data: CategoryCreate) { return this.catalog.createCategory(data); }
  @ResponseContract(Read.CategoryRead, 200)
  @Patch(':category_id') @Roles('admin') @BodyContract(categoryUpdate)
  update(@Param('category_id', idPipe) id: number, @Body(new SchemaPipe(categoryUpdate)) data: CategoryUpdate) { return this.catalog.updateCategory(id, data); }
  @Delete(':category_id') @Roles('admin') @HttpCode(204)
  remove(@Param('category_id', idPipe) id: number) { return this.catalog.deleteCategory(id); }
}
@ApiTags('Subjects')
@Controller('subjects')
export class SubjectsController {
  constructor(private readonly catalog: CatalogService) {}
  @ResponseContract(Read.SubjectRead.array(), 200)
  @Get() @Public() list() { return this.catalog.subjects(); }
  @ResponseContract(Read.SubjectRead, 200)
  @Get(':subject_id') @Public() get(@Param('subject_id', idPipe) id: number) { return this.catalog.subject(id); }
  @ResponseContract(Read.SubjectRead, 201)
  @Post() @Roles('admin') @BodyContract(subjectCreate)
  create(@Body(new SchemaPipe(subjectCreate)) data: SubjectCreate) { return this.catalog.createSubject(data); }
  @ResponseContract(Read.SubjectRead, 200)
  @Patch(':subject_id') @Roles('admin') @BodyContract(subjectUpdate)
  update(@Param('subject_id', idPipe) id: number, @Body(new SchemaPipe(subjectUpdate)) data: SubjectUpdate) { return this.catalog.updateSubject(id, data); }
  @Delete(':subject_id') @Roles('admin') @HttpCode(204)
  remove(@Param('subject_id', idPipe) id: number) { return this.catalog.deleteSubject(id); }
}
@Module({ controllers: [CategoriesController, SubjectsController], providers: [CatalogService], exports: [CatalogService] })
export class CatalogModule {}
