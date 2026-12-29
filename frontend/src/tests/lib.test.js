import { describe, expect, it } from 'vitest';
import { certStatus } from '../lib/certifications';
import { spreadLabels, ticksFor, wrapLabel } from '../lib/chart';
import { hoursOn, mondayOf, isoDay, parseDay, periodOfShift, shortDate } from '../lib/dates';
import { applyFilters, bucketsOf, percent, prepare } from '../lib/report';

describe('dates', () => {
  it('lit les heures de garde sans les convertir', () => {
    expect(periodOfShift({ start: '2027-01-04T07:00:00Z' })).toBe('morning');
    expect(periodOfShift({ start: '2027-01-04T15:00:00Z' })).toBe('afternoon');
    expect(periodOfShift({ start: '2027-01-04T19:00:00', is_night: true })).toBe('night');
  });
  it('commence la semaine le lundi', () => {
    expect(isoDay(mondayOf(parseDay('2027-01-03')))).toBe('2026-12-28');   // un dimanche
    expect(isoDay(mondayOf(parseDay('2027-01-04')))).toBe('2027-01-04');
  });
  it('place une garde de nuit dans la journée de 7 h à 7 h', () => {
    expect(hoursOn('2027-01-04', '2027-01-04T23:00:00', '2027-01-05T07:00:00')).toEqual({ from: 16, to: 24 });
    expect(hoursOn('2027-01-04', '2027-01-05T07:00:00', '2027-01-05T15:00:00')).toBeNull();
  });
  it('écrit une date absente avec un tiret', () => expect(shortDate(null)).toBe('—'));
});

describe('certifications', () => {
  it('expire le jour même et prévient 60 jours avant', () => {
    const at = (expiration_date) => certStatus({ expiration_date }, '2027-01-01');
    expect([null, '2027-01-01', '2027-01-02', '2027-03-02', '2027-03-03'].map(at)).toEqual(['valid', 'expired', 'soon', 'soon', 'valid']);
  });
});

describe('rapport', () => {
  const shift = (start, service, assigned) => ({ start, service, assigned, min: 2 });
  it('regroupe par jour, puis par semaine au-delà d\'un mois', () => {
    expect(bucketsOf('2027-01-01', 7).list).toHaveLength(7);
    const weeks = bucketsOf('2027-01-01', 84);
    expect(weeks.byWeek).toBe(true);
    expect(weeks.of('2027-01-02')).toBe('2026-12-28');
    expect(weeks.list.flatMap(b => b.days)).toHaveLength(84);
  });
  it('filtre chaque visuel par les autres', () => {
    const rows = prepare([shift('2027-01-01T07:00', 'A', 2), shift('2027-01-01T07:00', 'B', 1)], bucketsOf('2027-01-01', 7));
    expect(rows.map(r => r.state)).toEqual(['full', 'short']);
    expect(applyFilters(rows, { service: 'A' })).toHaveLength(1);
    expect(applyFilters(rows, { service: 'A' }, 'service')).toHaveLength(2);
    expect(applyFilters(rows, { service: null, state: 'short' })).toHaveLength(1);
  });
  it('n\'arrondit jamais une couverture incomplète à 100 %', () => {
    expect(percent(1999, 2000)).toBe(99.9);
    expect(percent(0, 0)).toBe(0);
  });
});

describe('graphiques', () => {
  it('choisit des graduations rondes et entières', () => {
    expect(ticksFor(0)).toEqual([0, 1]);
    expect(ticksFor(3)).toEqual([0, 1, 2, 3]);
    expect(ticksFor(76)).toEqual([0, 20, 40, 60, 80]);
    for (const max of [1, 7, 13, 99, 101, 480]) expect(ticksFor(max).at(-1)).toBeGreaterThanOrEqual(max);
  });
  it('écarte les étiquettes sans sortir du cadre', () => {
    const ys = spreadLabels([{ y: 100 }, { y: 98 }, { y: 5 }], 20, 10, 105).map(l => l.y);
    expect(ys[0]).toBeGreaterThanOrEqual(10);
    expect(ys[1] - ys[0]).toBeGreaterThanOrEqual(20);
    expect(ys[2] - ys[1]).toBeGreaterThanOrEqual(20);
    expect(ys[2]).toBeLessThanOrEqual(105);
  });
  it('coupe les noms longs entre deux mots', () => {
    expect(wrapLabel('Urgences')).toEqual(['Urgences']);
    expect(wrapLabel('Soins Intensifs Cardio')).toEqual(['Soins Intensifs', 'Cardio']);
    expect(wrapLabel('Cardiologie Conventionnelle')).toEqual(['Cardiologie', 'Conventionnelle']);
  });
});
