import 'dart:typed_data';

import 'dish_image_picker_stub.dart'
    if (dart.library.html) 'dish_image_picker_web.dart';

typedef PickedDishImage = ({
  Uint8List bytes,
  String fileName,
  String mimeType,
});

Future<PickedDishImage?> pickDishImageFromDevice() => pickDishImageImpl();
