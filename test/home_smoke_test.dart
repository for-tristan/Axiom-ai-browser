import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:browser_mobile/home_page.dart';
import 'package:browser_mobile/theme.dart';

void main() {
  testWidgets('home renders content', (WidgetTester tester) async {
    await tester.pumpWidget(
      MaterialApp(theme: browserTheme(), home: const HomePage()),
    );
    await tester.pumpAndSettle();
    expect(find.text('Good evening.'), findsOneWidget);
    expect(find.text('Quick Access'), findsOneWidget);
  });
}
