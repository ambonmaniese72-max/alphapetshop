import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getBranchReceiptHeader } from '@/lib/branchReceipt';
import { getAlphaNative } from '@/lib/nativeBtPrint';

export interface ReceiptItem {
  name: string;
  qty: number;
  unit?: string;
  price: number;
  discount?: number;
  note?: string;
}

export interface ReceiptData {
  branchId?: string;
  invoiceNumber: string;
  date: string;
  customerName: string;
  customerPhone?: string;
  petName?: string;
  items: ReceiptItem[];
  subtotal: number;
  discountTotal: number;
  total: number;
  paymentMethod: string;
  amountPaid: number;
  change: number;
  notes?: string;
}

const formatRupiah = (value: number): string => {
  return 'Rp ' + Number(value || 0).toLocaleString('id-ID');
};

export function useReceiptPdf() {
  const downloadInvoicePdf = async (data: ReceiptData): Promise<'native' | 'web'> => {
    const header = getBranchReceiptHeader(data.branchId);
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a5',
    });

    const pageWidth = doc.internal.pageSize.getWidth();

    // Header (Monochrome clean style)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(header.title, 14, 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(80);
    doc.text(header.addressLine, 14, 21);

    doc.setDrawColor(20);
    doc.setLineWidth(0.4);
    doc.line(14, 25, pageWidth - 14, 25);

    // Invoice Meta
    doc.setTextColor(20);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text(`Invoice: ${data.invoiceNumber}`, 14, 32);
    doc.setFont('helvetica', 'normal');
    doc.text(`Tanggal: ${data.date}`, pageWidth - 14, 32, { align: 'right' });

    doc.text(`Pelanggan: ${data.customerName}`, 14, 37);
    if (data.petName) {
      doc.text(`Hewan: ${data.petName}`, pageWidth - 14, 37, { align: 'right' });
    }
    if (data.customerPhone) {
      doc.text(`No. HP: ${data.customerPhone}`, 14, 42);
    }

    // Items Table
    const tableBody = data.items.map((item) => {
      const qtyLabel = item.unit ? `${item.qty} ${item.unit}` : `${item.qty}`;
      const lineTotal = item.qty * item.price - (item.discount || 0);
      const nameWithNote = item.note ? `${item.name}\n(${item.note})` : item.name;
      return [
        nameWithNote,
        qtyLabel,
        formatRupiah(item.price),
        item.discount ? `-${formatRupiah(item.discount)}` : '-',
        formatRupiah(lineTotal),
      ];
    });

    autoTable(doc, {
      startY: data.customerPhone ? 47 : 42,
      head: [['Item', 'Qty', 'Harga', 'Diskon', 'Subtotal']],
      body: tableBody,
      theme: 'plain',
      styles: {
        fontSize: 8,
        cellPadding: 2,
        textColor: [20, 20, 20],
      },
      headStyles: {
        fontStyle: 'bold',
        fillColor: [240, 240, 240],
        textColor: [10, 10, 10],
      },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
      margin: { left: 14, right: 14 },
    });

    const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

    // Totals
    doc.setFontSize(9);
    doc.text('Subtotal', pageWidth - 60, finalY);
    doc.text(formatRupiah(data.subtotal), pageWidth - 14, finalY, { align: 'right' });

    doc.text('Diskon', pageWidth - 60, finalY + 5);
    doc.text(`-${formatRupiah(data.discountTotal)}`, pageWidth - 14, finalY + 5, { align: 'right' });

    doc.setLineWidth(0.3);
    doc.line(pageWidth - 60, finalY + 8, pageWidth - 14, finalY + 8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('TOTAL', pageWidth - 60, finalY + 13);
    doc.text(formatRupiah(data.total), pageWidth - 14, finalY + 13, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Pembayaran: ${data.paymentMethod}`, 14, finalY + 13);
    doc.text(`Bayar: ${formatRupiah(data.amountPaid)}`, 14, finalY + 18);
    doc.text(`Kembali: ${formatRupiah(data.change)}`, 14, finalY + 23);

    if (data.notes) {
      doc.setFontSize(8);
      doc.setTextColor(80);
      doc.text(`Catatan: ${data.notes}`, 14, finalY + 31);
    }

    doc.setFontSize(8);
    doc.setTextColor(110);
    doc.text('Terima kasih atas kepercayaan Anda!', pageWidth / 2, finalY + 42, { align: 'center' });

    const fileName = `${data.invoiceNumber}.pdf`;
    const native = getAlphaNative();
    if (native) {
      const dataUri = doc.output('datauristring');
      const base64 = dataUri.split(',')[1] || '';
      await native.saveFile({ fileName, mimeType: 'application/pdf', base64 });
      return 'native';
    }

    doc.save(fileName);
    return 'web';
  };

  const buildWhatsAppUrl = (data: ReceiptData): string => {
    const header = getBranchReceiptHeader(data.branchId);
    const rawPhone = (data.customerPhone || '').replace(/\D/g, '');
    const phone = rawPhone.startsWith('0') ? `62${rawPhone.slice(1)}` : rawPhone;

    const lines = [
      `*${header.title}*`,
      `Invoice: ${data.invoiceNumber}`,
      `Tanggal: ${data.date}`,
      `Pelanggan: ${data.customerName}`,
      data.petName ? `Hewan: ${data.petName}` : '',
      '------------------------',
      ...data.items.map(
        (i) => `- ${i.name} (${i.qty}${i.unit ? ' ' + i.unit : ''}) : ${formatRupiah(i.qty * i.price - (i.discount || 0))}`
      ),
      '------------------------',
      data.discountTotal > 0 ? `Diskon: -${formatRupiah(data.discountTotal)}` : '',
      `*TOTAL: ${formatRupiah(data.total)}*`,
      `Metode: ${data.paymentMethod}`,
      '',
      'Terima kasih!',
    ].filter(Boolean);

    const text = encodeURIComponent(lines.join('\n'));
    return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
  };

  return { downloadInvoicePdf, buildWhatsAppUrl };
}