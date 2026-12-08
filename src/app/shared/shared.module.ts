import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { BarChartComponent, BarListComponent, DonutChartComponent, LineChartComponent } from './components/charts.components';
import { IconComponent } from './components/icon.component';
import { ConfirmDialogComponent, ToastContainerComponent } from './components/overlay.components';
import {
  AvatarComponent,
  BadgeComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  ModalComponent,
  NotesComponent,
  PageHeaderComponent,
  PaginationComponent,
  RiskScoreComponent,
  SkeletonComponent,
  SortHeaderComponent,
  StatCardComponent,
  TabsComponent,
  TimelineComponent,
} from './components/ui.components';
import { SHARED_DIRECTIVES } from './directives/directives';
import { SHARED_PIPES } from './pipes/pipes';

const COMPONENTS = [
  IconComponent,
  PageHeaderComponent,
  StatCardComponent,
  BadgeComponent,
  RiskScoreComponent,
  AvatarComponent,
  PaginationComponent,
  SortHeaderComponent,
  EmptyStateComponent,
  ErrorStateComponent,
  SkeletonComponent,
  TabsComponent,
  TimelineComponent,
  NotesComponent,
  ModalComponent,
  ConfirmDialogComponent,
  ToastContainerComponent,
  LineChartComponent,
  BarChartComponent,
  DonutChartComponent,
  BarListComponent,
];

@NgModule({
  declarations: [...COMPONENTS, ...SHARED_PIPES, ...SHARED_DIRECTIVES],
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterModule],
  exports: [CommonModule, FormsModule, ReactiveFormsModule, RouterModule, ...COMPONENTS, ...SHARED_PIPES, ...SHARED_DIRECTIVES],
})
export class SharedModule {}
