/*
 * MSD-Zeiterfassung – Bericht exportieren (Excel, Word, PDF)
 *
 * Der Inhalt kommt aus MSDRechnen.berichtDaten(); hier wird er nur in die
 * Formate umgesetzt. Die Bibliotheken liegen im Ordner lib/ und werden erst
 * beim ersten Export geladen (offline aus dem Zwischenspeicher):
 *   lib/xlsx.mini.min.js              SheetJS Community Edition (Apache-2.0)
 *   lib/docx.iife.js                  docx (MIT)
 *   lib/jspdf.umd.min.js              jsPDF (MIT)
 *   lib/jspdf.plugin.autotable.min.js jsPDF-AutoTable (MIT)
 */
(function (global) {
  'use strict';

  const R = global.MSDRechnen;

  const LIBS = {
    excel: ['lib/xlsx.mini.min.js'],
    word: ['lib/docx.iife.js'],
    pdf: ['lib/jspdf.umd.min.js', 'lib/jspdf.plugin.autotable.min.js'],
  };
  const TYPEN = {
    excel: { endung: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    word: { endung: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
    pdf: { endung: 'pdf', mime: 'application/pdf' },
  };

  /* ---------- Bibliotheken nachladen ---------- */

  const geladen = {};
  function ladeSkript(src) {
    if (!geladen[src]) {
      geladen[src] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.onload = resolve;
        s.onerror = () => {
          delete geladen[src];
          reject(new Error('Die Datei ' + src + ' konnte nicht geladen werden.'));
        };
        document.head.appendChild(s);
      });
    }
    return geladen[src];
  }
  async function lade(format) {
    for (const src of LIBS[format]) await ladeSkript(src); // nacheinander (AutoTable braucht jsPDF)
  }

  /* ---------- Dateiname ---------- */

  function schulTeil(schule) {
    if (!schule) return 'alle-Schulen';
    return schule.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae')
      .replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss')
      .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'Schule';
  }
  /** z. B. MSD-Taetigkeitsnachweis_2026-03_GS-Musterstadt.xlsx */
  function dateiname(zeitTeil, schule, format) {
    return 'MSD-Taetigkeitsnachweis_' + zeitTeil + '_' + schulTeil(schule) + '.' + TYPEN[format].endung;
  }

  const stunden = (min) => Math.round(min / 60 * 10000) / 10000;
  const erstelltText = () => 'Erstellt mit MSD-Zeit am ' + R.fmtDatum(R.datumAus(new Date()));
  function tagZeilen(t) {
    return [t.wochentag, t.datumText, 'Stunden: ' + R.fmtStunden(t.minuten)];
  }

  /* ---------- Excel ---------- */

  function excelDatum(iso) {
    const [j, m, t] = iso.split('-').map(Number);
    return (Date.UTC(j, m - 1, t) - Date.UTC(1899, 11, 30)) / 864e5;
  }
  function blattAus(XLSX, zeilen, formate, breiten) {
    const ws = XLSX.utils.aoa_to_sheet(zeilen);
    const bereich = XLSX.utils.decode_range(ws['!ref']);
    for (let r = 1; r <= bereich.e.r; r++) {
      for (const [spalte, z] of Object.entries(formate)) {
        const zelle = ws[XLSX.utils.encode_cell({ r, c: Number(spalte) })];
        if (zelle && zelle.t === 'n') zelle.z = z;
      }
    }
    ws['!cols'] = breiten.map((w) => ({ wch: w }));
    return ws;
  }

  function excel(b) {
    const XLSX = global.XLSX;
    const wb = XLSX.utils.book_new();

    // Blatt „Einträge“: alle Einzeleinträge
    const eintraege = [['Datum', 'KW', 'Wochentag', 'von', 'bis', 'Stunden', 'Pause (min)', 'Schule', 'Tätigkeit', 'Std.', 'Notiz']];
    for (const e of b.eintraege) {
      eintraege.push([
        excelDatum(e.datum), R.isoWoche(e.datum).kw, R.WOCHENTAGE[R.wochentag(e.datum)],
        R.fmtZeit(e.von) || null, R.fmtZeit(e.bis) || null, stunden(e.dauer), e.pausenMinuten || 0,
        e.schule || null, R.taetigkeitenVon(e).join('; '), e.ustd || null, e.notiz || null,
      ]);
    }
    const wsE = blattAus(XLSX, eintraege, { 0: 'dd.mm.yyyy', 5: '0.00' }, [11, 5, 11, 7, 7, 9, 11, 22, 40, 5, 30]);
    if (b.eintraege.length) wsE['!autofilter'] = { ref: 'A1:K' + (b.eintraege.length + 1) };
    XLSX.utils.book_append_sheet(wb, wsE, 'Einträge');

    // Blatt „Wochen“: Ist, Soll, Differenz, Saldo
    const mitAlle = b.schule !== null;
    const kopf = ['Jahr', 'KW', 'von', 'bis', mitAlle ? 'Ist an dieser Schule (h)' : 'Ist (h)'];
    if (mitAlle) kopf.push('Ist alle Schulen (h)');
    kopf.push('Soll (h)', 'Differenz (h)', 'Saldo gesamt (h)', 'Grund für geändertes Soll');
    const wochen = [kopf];
    for (const w of b.wochen) {
      const z = [w.jahr, w.kw, excelDatum(w.von), excelDatum(w.bis), stunden(w.ist)];
      if (mitAlle) z.push(stunden(w.istAlle));
      z.push(stunden(w.soll), stunden(w.differenz), stunden(w.saldo), w.grund);
      wochen.push(z);
    }
    const n = b.wochen.length;
    const zahlSpalten = mitAlle ? [4, 5, 6, 7] : [4, 5, 6];
    const formate = { 2: 'dd.mm.yyyy', 3: 'dd.mm.yyyy' };
    for (const c of zahlSpalten.concat([zahlSpalten[zahlSpalten.length - 1] + 1])) formate[c] = '0.00';
    const summenZeile = ['Summe', null, null, null];
    wochen.push(summenZeile.concat(zahlSpalten.map(() => 0), [stunden(b.summe.saldo), null]));
    const wsW = blattAus(XLSX, wochen, formate, [7, 5, 11, 11, 12].concat(mitAlle ? [14] : [], [10, 12, 15, 26]));
    // Summen als Formeln, damit in Excel weitergerechnet werden kann
    const werte = mitAlle ? [b.summe.ist, b.summe.istAlle, b.summe.soll, b.summe.differenz]
      : [b.summe.ist, b.summe.soll, b.summe.differenz];
    zahlSpalten.forEach((c, i) => {
      const buchstabe = XLSX.utils.encode_col(c);
      const ziel = XLSX.utils.encode_cell({ r: n + 1, c });
      wsW[ziel] = n ? { t: 'n', f: 'SUM(' + buchstabe + '2:' + buchstabe + (n + 1) + ')', v: stunden(werte[i]), z: '0.00' }
        : { t: 'n', v: 0, z: '0.00' };
    });
    XLSX.utils.book_append_sheet(wb, wsW, 'Wochen');

    // Blatt „Kopf“: Angaben wie im Nachweis
    const kopfZeilen = [[b.titel], [b.person || ''], [b.stunden || ''], [b.zeitraum], [erstelltText()], []];
    for (const s of b.summen) kopfZeilen.push([s.text, stunden(s.minuten)]);
    const wsK = blattAus(XLSX, kopfZeilen, { 1: '0.00' }, [48, 12]);
    XLSX.utils.book_append_sheet(wb, wsK, 'Kopf');

    const daten = XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true });
    return new Blob([daten], { type: TYPEN.excel.mime });
  }

  /* ---------- Word ---------- */

  async function word(b) {
    const D = global.docx;
    const A4 = { width: 11906, height: 16838 };
    const RAND = 1134; // 2 cm
    const BREITE = A4.width - 2 * RAND;
    const SPALTEN = [2300, 2300, BREITE - 4600];
    const absatz = (text, o) => {
      o = o || {};
      return new D.Paragraph({
        keepNext: !!o.keepNext,
        spacing: { before: o.before || 0, after: o.after === undefined ? 60 : o.after },
        children: [new D.TextRun({ text: text || '', bold: !!o.bold, size: o.size || 21, color: o.color })],
      });
    };
    const rahmen = { style: D.BorderStyle.SINGLE, size: 4, color: 'A9B6B4' };
    const zelle = (zeilen, breite, o) => {
      o = o || {};
      return new D.TableCell({
        width: { size: breite, type: D.WidthType.DXA },
        margins: { top: 50, bottom: 50, left: 90, right: 90 },
        shading: o.kopf ? { fill: 'E2EEED', type: D.ShadingType.CLEAR, color: 'auto' } : undefined,
        borders: { top: rahmen, bottom: rahmen, left: rahmen, right: rahmen },
        children: (zeilen.length ? zeilen : ['']).map((z, i) => new D.Paragraph({
          spacing: { after: 0 },
          children: [new D.TextRun({ text: z, size: 20, bold: !!o.kopf || (o.ersteFett && i === 0) })],
        })),
      });
    };
    const kinder = [
      absatz(b.titel, { bold: true, size: 28, after: 80 }),
    ];
    if (b.person) kinder.push(absatz(b.person));
    if (b.stunden) kinder.push(absatz(b.stunden));
    kinder.push(absatz(b.zeitraum, { bold: true, after: 160 }));

    for (const w of b.wochen) {
      kinder.push(absatz(w.titel, { bold: true, size: 24, before: 200, after: 80, keepNext: true }));
      if (!w.ohneTabelle) {
        const zeilen = [new D.TableRow({
          tableHeader: true, cantSplit: true,
          children: [zelle(['Tag'], SPALTEN[0], { kopf: true }), zelle(['Arbeitszeit'], SPALTEN[1], { kopf: true }),
            zelle(['Tätigkeiten'], SPALTEN[2], { kopf: true })],
        })];
        for (const t of w.tage) {
          zeilen.push(new D.TableRow({
            cantSplit: true,
            children: [zelle(tagZeilen(t), SPALTEN[0], { ersteFett: true }), zelle(t.zeiten, SPALTEN[1]), zelle(t.taetigkeiten, SPALTEN[2])],
          }));
        }
        kinder.push(new D.Table({ width: { size: BREITE, type: D.WidthType.DXA }, columnWidths: SPALTEN, rows: zeilen }));
      }
      kinder.push(absatz(w.zeile, { size: 20, before: 80, after: 120 }));
    }

    kinder.push(absatz('Zusammenfassung', { bold: true, size: 24, before: 240, after: 80, keepNext: true }));
    kinder.push(new D.Table({
      width: { size: BREITE, type: D.WidthType.DXA },
      columnWidths: [BREITE - 2400, 2400],
      rows: b.summen.map((s) => new D.TableRow({
        cantSplit: true,
        children: [zelle([s.text], BREITE - 2400), zelle([s.wert], 2400, { ersteFett: true })],
      })),
    }));

    const doc = new D.Document({
      creator: 'MSD-Zeit',
      title: b.titel,
      styles: { default: { document: { run: { font: 'Calibri', size: 21 } } } },
      sections: [{
        properties: {
          page: { size: { width: A4.width, height: A4.height, orientation: D.PageOrientation.PORTRAIT },
            margin: { top: RAND, bottom: RAND, left: RAND, right: RAND } },
        },
        footers: {
          default: new D.Footer({
            children: [new D.Paragraph({
              alignment: D.AlignmentType.RIGHT,
              children: [new D.TextRun({ size: 16, color: '5A6A6D', children: [erstelltText() + ' · Seite ', D.PageNumber.CURRENT, ' von ', D.PageNumber.TOTAL_PAGES] })],
            })],
          }),
        },
        children: kinder,
      }],
    });
    return D.Packer.toBlob(doc);
  }

  /* ---------- PDF ---------- */

  // Standardschrift im PDF kennt nur „WinAnsi“-Zeichen; alles andere wird ersetzt.
  const WINANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
  function pdfText(t) {
    return String(t || '').replace(/−/g, '-').replace(/→/g, '->').split('').map((c) => {
      const k = c.charCodeAt(0);
      if (c === '\n' || (k >= 32 && k <= 126) || (k >= 160 && k <= 255) || WINANSI_EXTRA.includes(c)) return c;
      return '?';
    }).join('');
  }

  function pdf(b) {
    const { jsPDF } = global.jspdf;
    const autoTable = global.autoTable;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    const L = 15, BREITE = 180, UNTEN = 280;
    let y = 18;
    const text = (t, o) => {
      o = o || {};
      doc.setFont('helvetica', o.fett ? 'bold' : 'normal');
      doc.setFontSize(o.groesse || 10);
      doc.setTextColor(28, 43, 46);
      const zeilen = doc.splitTextToSize(pdfText(t), BREITE);
      const hoehe = (o.groesse || 10) * 0.45;
      if (y + zeilen.length * hoehe > UNTEN) { doc.addPage(); y = 18; }
      doc.text(zeilen, L, y);
      y += zeilen.length * hoehe + (o.danach || 1.5);
    };
    const tabelle = (opt) => {
      autoTable(doc, Object.assign({
        startY: y, theme: 'grid', margin: { left: L, right: L, top: 15, bottom: 18 }, rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.6, textColor: [28, 43, 46], lineColor: [169, 182, 180], lineWidth: 0.2, valign: 'top' },
        headStyles: { fillColor: [226, 238, 237], textColor: [23, 84, 90], fontStyle: 'bold' },
      }, opt));
      y = doc.lastAutoTable.finalY + 5.5;
    };

    text(b.titel, { fett: true, groesse: 14, danach: 2 });
    if (b.person) text(b.person);
    if (b.stunden) text(b.stunden);
    text(b.zeitraum, { fett: true, danach: 5 });

    for (const w of b.wochen) {
      if (y > UNTEN - 35) { doc.addPage(); y = 18; } // Überschrift nicht allein am Seitenende
      text(w.titel, { fett: true, groesse: 11.5, danach: 1 });
      if (!w.ohneTabelle) {
        tabelle({
          head: [['Tag', 'Arbeitszeit', 'Tätigkeiten']],
          body: w.tage.map((t) => [pdfText(tagZeilen(t).join('\n')), pdfText(t.zeiten.join('\n')), pdfText(t.taetigkeiten.join('\n'))]),
          columnStyles: { 0: { cellWidth: 36 }, 1: { cellWidth: 36 } },
          didParseCell: (d) => {
            if (d.section === 'body' && d.column.index === 0) d.cell.styles.fontStyle = 'normal';
          },
        });
      }
      text(w.zeile, { groesse: 9.5, danach: 5 });
    }

    if (y > UNTEN - 40) { doc.addPage(); y = 18; }
    text('Zusammenfassung', { fett: true, groesse: 11.5, danach: 1 });
    tabelle({
      body: b.summen.map((s) => [pdfText(s.text), pdfText(s.wert)]),
      columnStyles: { 1: { cellWidth: 40, halign: 'right', fontStyle: 'bold' } },
    });

    const seiten = doc.getNumberOfPages();
    for (let i = 1; i <= seiten; i++) {
      doc.setPage(i);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(90, 106, 109);
      doc.text(pdfText(erstelltText()), L, 290);
      doc.text('Seite ' + i + ' von ' + seiten, L + BREITE, 290, { align: 'right' });
    }
    doc.setProperties({ title: pdfText(b.titel), creator: 'MSD-Zeit' });
    return doc.output('blob');
  }

  /** Erstellt die Datei. Rückgabe: File */
  async function erstelle(bericht, format, name) {
    await lade(format);
    let blob;
    if (format === 'excel') blob = excel(bericht);
    else if (format === 'word') blob = await word(bericht);
    else blob = pdf(bericht);
    return new File([blob], name, { type: TYPEN[format].mime });
  }

  global.MSDExport = { lade, erstelle, dateiname, schulTeil, pdfText, TYPEN };
})(typeof window !== 'undefined' ? window : globalThis);
