import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:zaad_auth/zaad_auth.dart';

void main() {
  test(
    'stores tokens securely and rotates them after an expired access token',
    () async {
      final tokenStore = MemoryTokenStore();
      var identityRequests = 0;
      final client = MockClient((request) async {
        if (request.url.path.endsWith('/auth/login')) {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'accessToken': 'access-old',
                'refreshToken': 'refresh-old',
                'user': {
                  'id': '5',
                  'roles': ['customer'],
                },
              },
            }),
            200,
          );
        }
        if (request.url.path.endsWith('/auth/refresh')) {
          expect(jsonDecode(request.body)['refreshToken'], 'refresh-old');
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'accessToken': 'access-new',
                'refreshToken': 'refresh-new',
                'user': {
                  'id': '5',
                  'roles': ['customer'],
                },
              },
            }),
            200,
          );
        }
        if (request.url.path.endsWith('/auth/me')) {
          identityRequests++;
          if (request.headers['authorization'] == 'Bearer access-old') {
            return http.Response(
              jsonEncode({
                'success': false,
                'data': null,
                'message': 'Expired',
                'errorCode': 'UNAUTHENTICATED',
              }),
              401,
            );
          }
          expect(request.headers['authorization'], 'Bearer access-new');
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'id': '5',
                'roles': ['customer'],
              },
            }),
            200,
          );
        }
        return http.Response('Not found', 404);
      });
      final api = AuthApi(
        baseUrl: 'https://api.example.test/api/v1',
        tokenStore: tokenStore,
        client: client,
      );

      await api.login(login: '+966500000000', password: 'long-test-password');
      final response = await api.get('/auth/me');

      expect(response.statusCode, 200);
      expect(identityRequests, 2);
      expect(await tokenStore.readAccessToken(), 'access-new');
      expect(await tokenStore.readRefreshToken(), 'refresh-new');
    },
  );
}
