// ignore_for_file: avoid_web_libraries_in_flutter, deprecated_member_use
import 'dart:async';
import 'dart:html' as html;
import 'dart:typed_data';

Future<({Uint8List bytes, String fileName, String mimeType})?>
pickDishImageImpl() async {
  final completer =
      Completer<({Uint8List bytes, String fileName, String mimeType})?>();
  final input = html.FileUploadInputElement()
    ..accept = 'image/png,image/jpeg,image/webp'
    ..multiple = false;

  late StreamSubscription<html.Event> changeSub;
  late StreamSubscription<html.Event> focusSub;

  void finish(({Uint8List bytes, String fileName, String mimeType})? value) {
    if (completer.isCompleted) return;
    changeSub.cancel();
    focusSub.cancel();
    completer.complete(value);
  }

  changeSub = input.onChange.listen((_) async {
    final files = input.files;
    if (files == null || files.isEmpty) {
      finish(null);
      return;
    }
    final file = files.first;
    final reader = html.FileReader();
    reader.readAsArrayBuffer(file);
    await reader.onLoadEnd.first;
    final result = reader.result;
    if (result is Uint8List) {
      final rawType = file.type.toLowerCase();
      final lowerName = file.name.toLowerCase();
      final mime = rawType.startsWith('image/')
          ? rawType
          : lowerName.endsWith('.png')
          ? 'image/png'
          : lowerName.endsWith('.webp')
          ? 'image/webp'
          : 'image/jpeg';
      finish((bytes: result, fileName: file.name, mimeType: mime));
    } else if (result is ByteBuffer) {
      final bytes = Uint8List.view(result);
      final rawType = file.type.toLowerCase();
      final lowerName = file.name.toLowerCase();
      final mime = rawType.startsWith('image/')
          ? rawType
          : lowerName.endsWith('.png')
          ? 'image/png'
          : lowerName.endsWith('.webp')
          ? 'image/webp'
          : 'image/jpeg';
      finish((bytes: bytes, fileName: file.name, mimeType: mime));
    } else {
      finish(null);
    }
  });

  focusSub = html.window.onFocus.listen((_) {
    Future<void>.delayed(const Duration(milliseconds: 500), () {
      if ((input.files == null || input.files!.isEmpty) &&
          !completer.isCompleted) {
        finish(null);
      }
    });
  });

  input.click();
  return completer.future;
}
