using System.Net.Http.Headers;

namespace Gatehouse.Catalog.SecurityTests;

// The release gate (CLAUDE.md / issue #8): the Catalog service must refuse any
// request that doesn't carry a JWT signed by Oathkeeper, proving the service
// stays zero-trust regardless of whether the gateway is even reachable.
//
// Needs the Docker Compose stack plus docker-compose.test.yml already running
// (CONTRIBUTING.md "Running tests"). If it isn't, these tests fail on connection
// rather than skip: a gate that skips would look green without checking anything.
[Trait("Category", "Security")]
public sealed class GatewayBypassTests
{
    // Published only by docker-compose.test.yml.
    private static readonly Uri CatalogAddress = new("http://127.0.0.1:5081");

    // Published by docker-compose.yml.
    private static readonly Uri KratosPublicAddress = new("http://127.0.0.1:4433");
    private static readonly Uri OathkeeperProxyAddress = new("http://127.0.0.1:4455");

    [Fact]
    public async Task DirectRequestWithNoTokenIsRejected()
    {
        using var catalog = new HttpClient { BaseAddress = CatalogAddress };

        using var response = await catalog.GetAsync("/products");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task DirectRequestWithGarbageTokenIsRejected()
    {
        using var catalog = new HttpClient { BaseAddress = CatalogAddress };
        using var request = new HttpRequestMessage(HttpMethod.Get, "/products");
        request.Headers.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            "not-a-real-jwt.signed-by-nobody.garbage"
        );

        using var response = await catalog.SendAsync(request);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task RequestThroughGatewayWithValidSessionSucceeds()
    {
        var sessionCookie = await KratosBrowserSession.RegisterAndGetSessionCookieAsync(
            KratosPublicAddress,
            $"{Guid.NewGuid()}@example.test",
            "correct-horse-battery-staple",
            CancellationToken.None
        );

        using var oathkeeper = new HttpClient { BaseAddress = OathkeeperProxyAddress };
        using var request = new HttpRequestMessage(HttpMethod.Get, "/products");
        request.Headers.Add("Cookie", sessionCookie);

        using var response = await oathkeeper.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }
}
