import { ChangeDetectionStrategy, Component, Input, OnChanges } from '@angular/core';

export interface Datum {
  label: string;
  value: number;
}

export const CHART_COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#64748b'];

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(v)));
  return Math.ceil(v / mag) * mag;
}

@Component({
  selector: 'app-line-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="chart" (mouseleave)="hover = -1">
      <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" preserveAspectRatio="none" class="chart__svg" [style.height.px]="height" (mousemove)="onMove($event)">
        <g class="chart__grid">
          <line *ngFor="let t of ticks" [attr.x1]="P" [attr.x2]="W - 4" [attr.y1]="y(t)" [attr.y2]="y(t)"></line>
        </g>
        <path [attr.d]="area" class="chart__area" [style.fill]="color"></path>
        <path [attr.d]="line" class="chart__line" [style.stroke]="color"></path>
        <g *ngIf="hover >= 0">
          <line [attr.x1]="x(hover)" [attr.x2]="x(hover)" y1="6" [attr.y2]="H - 22" class="chart__cursor"></line>
          <circle [attr.cx]="x(hover)" [attr.cy]="y(data[hover].value)" r="4" [style.fill]="color" class="chart__dot"></circle>
        </g>
        <text *ngFor="let t of ticks" class="chart__tick" x="2" [attr.y]="y(t) + 4">{{ t }}</text>
        <ng-container *ngFor="let d of data; let i = index">
          <text *ngIf="i % labelEvery === 0" class="chart__label" [attr.x]="x(i)" [attr.y]="H - 4" text-anchor="middle">{{ d.label }}</text>
        </ng-container>
      </svg>
      <div class="chart__tooltip" *ngIf="hover >= 0" [style.left.%]="(x(hover) / W) * 100">
        <strong>{{ data[hover].value }}</strong> {{ unit }}<br /><span>{{ data[hover].label }}</span>
      </div>
    </div>
  `,
})
export class LineChartComponent implements OnChanges {
  @Input() data: Datum[] = [];
  @Input() height = 220;
  @Input() color = '#4f46e5';
  @Input() unit = '';
  readonly W = 600;
  readonly H = 220;
  readonly P = 28;
  max = 1;
  ticks: number[] = [];
  line = '';
  area = '';
  hover = -1;
  labelEvery = 1;

  ngOnChanges(): void {
    this.max = niceMax(Math.max(...this.data.map(d => d.value), 1));
    this.ticks = [0, this.max / 2, this.max].map(v => Math.round(v));
    this.labelEvery = Math.max(1, Math.ceil(this.data.length / 7));
    const pts = this.data.map((d, i) => `${this.x(i)},${this.y(d.value)}`);
    this.line = pts.length ? 'M' + pts.join(' L') : '';
    this.area = pts.length ? `${this.line} L${this.x(this.data.length - 1)},${this.H - 22} L${this.x(0)},${this.H - 22} Z` : '';
  }

  x(i: number): number {
    return this.P + (i * (this.W - this.P - 8)) / Math.max(1, this.data.length - 1);
  }

  y(v: number): number {
    return 8 + (1 - v / this.max) * (this.H - 32);
  }

  onMove(e: MouseEvent): void {
    const rect = (e.currentTarget as SVGElement).getBoundingClientRect();
    const rel = ((e.clientX - rect.left) / rect.width) * this.W;
    const i = Math.round(((rel - this.P) / (this.W - this.P - 8)) * (this.data.length - 1));
    this.hover = Math.max(0, Math.min(this.data.length - 1, i));
  }
}

export interface Series {
  name: string;
  color: string;
  values: number[];
}

@Component({
  selector: 'app-bar-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="chart">
      <div class="chart__legend" *ngIf="series.length > 1">
        <span *ngFor="let s of series"><i [style.background]="s.color"></i>{{ s.name }}</span>
      </div>
      <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" class="chart__svg" [style.height.px]="height" preserveAspectRatio="none">
        <g class="chart__grid">
          <line *ngFor="let t of [0, 0.5, 1]" x1="0" [attr.x2]="W" [attr.y1]="8 + (1 - t) * (H - 30)" [attr.y2]="8 + (1 - t) * (H - 30)"></line>
        </g>
        <ng-container *ngFor="let label of labels; let i = index">
          <rect *ngFor="let s of series; let j = index" class="chart__bar" [attr.x]="barX(i, j)" [attr.y]="barY(s.values[i])" [attr.width]="barW" [attr.height]="H - 22 - barY(s.values[i])" [style.fill]="s.color" rx="3">
            <title>{{ s.name }} · {{ label }}: {{ format(s.values[i]) }}</title>
          </rect>
          <text class="chart__label" [attr.x]="groupX(i) + groupW / 2" [attr.y]="H - 4" text-anchor="middle">{{ label }}</text>
        </ng-container>
      </svg>
    </div>
  `,
})
export class BarChartComponent implements OnChanges {
  @Input() labels: string[] = [];
  @Input() series: Series[] = [];
  @Input() height = 200;
  @Input() money = false;
  readonly W = 600;
  readonly H = 200;
  max = 1;
  groupW = 0;
  barW = 0;

  ngOnChanges(): void {
    this.max = niceMax(Math.max(1, ...this.series.flatMap(s => s.values)));
    this.groupW = this.W / Math.max(1, this.labels.length);
    this.barW = Math.min(46, (this.groupW * 0.7) / Math.max(1, this.series.length));
  }

  groupX(i: number): number {
    return i * this.groupW;
  }

  barX(i: number, j: number): number {
    const inner = this.barW * this.series.length;
    return this.groupX(i) + (this.groupW - inner) / 2 + j * this.barW;
  }

  barY(v: number): number {
    return 8 + (1 - (v || 0) / this.max) * (this.H - 30);
  }

  format(v: number): string {
    return this.money ? '$' + Math.round(v).toLocaleString('en-US') : String(v);
  }
}

@Component({
  selector: 'app-donut-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="donut">
      <svg viewBox="0 0 42 42" class="donut__svg" [style.width.px]="size" [style.height.px]="size">
        <circle cx="21" cy="21" r="15.915" fill="transparent" stroke="var(--border)" stroke-width="5"></circle>
        <circle *ngFor="let s of segments" cx="21" cy="21" r="15.915" fill="transparent" [attr.stroke]="s.color" stroke-width="5"
          [attr.stroke-dasharray]="s.pct + ' ' + (100 - s.pct)" [attr.stroke-dashoffset]="s.offset">
          <title>{{ s.label }}: {{ s.value }}</title>
        </circle>
        <text x="21" y="21" class="donut__total">{{ total }}</text>
        <text x="21" y="26.5" class="donut__caption">{{ caption }}</text>
      </svg>
      <ul class="donut__legend">
        <li *ngFor="let s of segments">
          <i [style.background]="s.color"></i><span class="donut__label">{{ s.label | statusLabel }}</span><strong>{{ s.value }}</strong>
        </li>
      </ul>
    </div>
  `,
})
export class DonutChartComponent implements OnChanges {
  @Input() data: Datum[] = [];
  @Input() colors: string[] = CHART_COLORS;
  @Input() size = 150;
  @Input() caption = 'total';
  total = 0;
  segments: (Datum & { pct: number; offset: number; color: string })[] = [];

  ngOnChanges(): void {
    this.total = this.data.reduce((s, d) => s + d.value, 0);
    let acc = 0;
    this.segments = this.data.map((d, i) => {
      const pct = this.total ? (d.value / this.total) * 100 : 0;
      const seg = { ...d, pct, offset: 25 - acc, color: this.colors[i % this.colors.length] };
      acc += pct;
      return seg;
    });
  }
}

@Component({
  selector: 'app-bar-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="bar-list">
      <li *ngFor="let d of data; let i = index">
        <div class="bar-list__row">
          <span>{{ d.label | statusLabel }}</span>
          <strong>{{ money ? (d.value | money: 'USD':true) : d.value }}</strong>
        </div>
        <div class="bar-list__track"><div class="bar-list__fill" [style.width.%]="max ? (d.value / max) * 100 : 0" [style.background]="colors[i % colors.length]"></div></div>
      </li>
    </ul>
  `,
})
export class BarListComponent implements OnChanges {
  @Input() data: Datum[] = [];
  @Input() money = false;
  @Input() colors: string[] = CHART_COLORS;
  max = 0;

  ngOnChanges(): void {
    this.max = Math.max(0, ...this.data.map(d => d.value));
  }
}
